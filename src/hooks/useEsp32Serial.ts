"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { showToast } from "@/lib/auth/session";
import {
  ESP32_SERIAL_FILTERS,
  MAX_SERIAL_LOG_LINES,
  SERIAL_BAUD_RATE,
} from "@/lib/serial/filters";
import {
  extractPassiveBootInfo,
  isAppBootMarker,
  isFleetTrackerLogMarker,
  isRomUnflashedBootLine,
  parseKvLine,
} from "@/lib/serial/parser";
import type { UsbConnectionStatus, UsbDeviceInfo } from "@/types/serial";

interface LineWaiter {
  predicate: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface UseEsp32SerialOptions {
  onDetectedDeviceId?: (deviceId: string) => void;
  onSyncDevicesAfterProbe?: () => Promise<void>;
}

const INITIAL_USB_INFO: UsbDeviceInfo = {
  deviceId: null,
  firmware: null,
  nvsAuthLabel: null,
  nvsConfigured: null,
  chipSerial: null,
};

export function useEsp32Serial({
  onDetectedDeviceId,
  onSyncDevicesAfterProbe,
}: UseEsp32SerialOptions = {}) {
  const [connected, setConnected] = useState(false);
  const [probing, setProbing] = useState(false);
  const [unflashed, setUnflashed] = useState(false);
  const [blankModalOpen, setBlankModalOpen] = useState(false);
  const [blankModalReason, setBlankModalReason] = useState("");
  const [usbInfo, setUsbInfo] = useState<UsbDeviceInfo>(INITIAL_USB_INFO);
  const [serialLines, setSerialLines] = useState<string[]>([]);

  const portRef = useRef<SerialPort | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const writerRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const readAbortRef = useRef(false);
  const disconnectingRef = useRef(false);

  const fleetDetectedRef = useRef(false);
  const appBootSeenRef = useRef(false);
  const unflashedRef = useRef(false);
  const needsFollowupRef = useRef(false);
  const followupInFlightRef = useRef(false);
  const probeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const probeReadyCbRef = useRef<(() => void) | null>(null);
  const lineWaitersRef = useRef<LineWaiter[]>([]);
  const usbInfoRef = useRef<UsbDeviceInfo>(INITIAL_USB_INFO);

  const onDetectedDeviceIdRef = useRef(onDetectedDeviceId);
  const onSyncDevicesRef = useRef(onSyncDevicesAfterProbe);
  useEffect(() => {
    onDetectedDeviceIdRef.current = onDetectedDeviceId;
    onSyncDevicesRef.current = onSyncDevicesAfterProbe;
  }, [onDetectedDeviceId, onSyncDevicesAfterProbe]);

  const updateUsbInfo = useCallback(
    (updater: UsbDeviceInfo | ((prev: UsbDeviceInfo) => UsbDeviceInfo)) => {
      setUsbInfo((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        usbInfoRef.current = next;
        return next;
      });
    },
    [],
  );

  const appendSerialLog = useCallback((line: string) => {
    setSerialLines((prev) => {
      const next = [...prev, line];
      if (next.length > MAX_SERIAL_LOG_LINES) {
        return next.slice(next.length - MAX_SERIAL_LOG_LINES);
      }
      return next;
    });
  }, []);

  const clearLogs = useCallback(() => {
    setSerialLines([]);
  }, []);

  const closeBlankModal = useCallback(() => {
    setBlankModalOpen(false);
  }, []);

  const openBlankModal = useCallback(
    (reasonText: string) => {
      unflashedRef.current = true;
      setUnflashed(true);
      updateUsbInfo((prev) => ({ ...prev, firmware: "No Firmware Detected" }));
      setBlankModalReason(reasonText ? `Observed on USB: ${reasonText}` : "");
      setBlankModalOpen(true);
    },
    [updateUsbInfo],
  );

  const markFleetFirmwareDetected = useCallback(() => {
    fleetDetectedRef.current = true;
    if (unflashedRef.current) {
      unflashedRef.current = false;
      setUnflashed(false);
      setBlankModalOpen(false);
    }
  }, []);

  const applyDetectedDeviceId = useCallback(
    (devId: string | undefined) => {
      if (!devId || devId === "UNSET" || devId === "NONE") return;
      updateUsbInfo((prev) => ({ ...prev, deviceId: devId }));
      onDetectedDeviceIdRef.current?.(devId);
    },
    [updateUsbInfo],
  );

  const waitForSerialLine = useCallback(
    (predicate: (line: string) => boolean, timeoutMs = 6000) => {
      return new Promise<string>((resolve, reject) => {
        const entry: LineWaiter = {
          predicate,
          resolve,
          reject,
          timer: setTimeout(() => {
            const idx = lineWaitersRef.current.indexOf(entry);
            if (idx !== -1) lineWaitersRef.current.splice(idx, 1);
            reject(new Error(`Timed out waiting for ESP32 serial response (${timeoutMs}ms)`));
          }, timeoutMs),
        };
        lineWaitersRef.current.push(entry);
      });
    },
    [],
  );

  const sendSerialCommand = useCallback(
    async (
      cmd: string,
      expectPrefix = "@POC ",
      timeoutMs = 6000,
      retries = 1,
    ): Promise<string> => {
      const enc = new TextEncoder();
      for (let attempt = 0; attempt <= retries; attempt++) {
        const writer = writerRef.current;
        if (!writer) throw new Error("ESP32 USB not connected.");

        // Flush any leftover framing/noise byte in ESP32 UART RX buffer before sending real command
        await writer.write(enc.encode("\n"));
        await new Promise((r) => setTimeout(r, 60));

        const promise = waitForSerialLine(
          (line) =>
            line.startsWith(expectPrefix) ||
            line.startsWith("@POC ERR ") ||
            line.startsWith("@POC OK "),
          timeoutMs,
        );
        await writer.write(enc.encode(`${cmd}\n`));
        const reply = await promise;
        if (reply.startsWith("@POC ERR ")) {
          if (attempt < retries && reply.startsWith("@POC ERR UNKNOWN_CMD")) {
            await new Promise((r) => setTimeout(r, 120));
            continue;
          }
          throw new Error(reply);
        }
        return reply;
      }
      throw new Error("ESP32 serial command failed.");
    },
    [waitForSerialLine],
  );

  const runFollowupUsbProbe = useCallback(async () => {
    if (!portRef.current || !needsFollowupRef.current || followupInFlightRef.current) return;
    followupInFlightRef.current = true;
    needsFollowupRef.current = false;
    try {
      await sendSerialCommand("DEVICE_INFO", "@POC DEVICE_INFO", 3500);
      if (!portRef.current) return;
      await sendSerialCommand("AUTH_STATUS", "@POC AUTH", 3500);
      if (portRef.current && onSyncDevicesRef.current) {
        await onSyncDevicesRef.current();
      }
    } catch (err) {
      if (portRef.current) {
        const msg = err instanceof Error ? err.message : String(err);
        appendSerialLog(`[WebSerial Follow-up Probe] ${msg}`);
      }
    } finally {
      followupInFlightRef.current = false;
    }
  }, [appendSerialLog, sendSerialCommand]);

  const scheduleReadyProbe = useCallback(() => {
    if (probeReadyCbRef.current) {
      const cb = probeReadyCbRef.current;
      probeReadyCbRef.current = null;
      setTimeout(cb, 80);
    }
  }, []);

  const handleIncomingSerialLine = useCallback(
    (line: string) => {
      appendSerialLog(line);

      if (!fleetDetectedRef.current && isRomUnflashedBootLine(line)) {
        if (probeTimerRef.current) {
          clearTimeout(probeTimerRef.current);
          probeTimerRef.current = null;
        }
        probeReadyCbRef.current = null;
        setProbing(false);
        openBlankModal(line);
        return;
      }

      if (isAppBootMarker(line)) {
        appBootSeenRef.current = true;
      }

      const pocIdx = line.indexOf("@POC ");
      const pocLine = pocIdx !== -1 ? line.slice(pocIdx) : "";

      if (pocLine || isFleetTrackerLogMarker(line)) {
        markFleetFirmwareDetected();
      }

      if (pocLine.startsWith("@POC READY ")) {
        const kv = parseKvLine(pocLine);
        updateUsbInfo((prev) => ({
          ...prev,
          firmware:
            kv.fw && (!prev.firmware || prev.firmware === "No Firmware Detected")
              ? kv.fw
              : prev.firmware,
          chipSerial: kv.sn && !prev.chipSerial ? kv.sn : prev.chipSerial,
        }));
        scheduleReadyProbe();
        if (needsFollowupRef.current) void runFollowupUsbProbe();
      } else if (pocLine.startsWith("@POC LOOP_READY")) {
        scheduleReadyProbe();
        if (needsFollowupRef.current) void runFollowupUsbProbe();
      } else if (pocLine.startsWith("@POC PONG ")) {
        const kv = parseKvLine(pocLine);
        updateUsbInfo((prev) => ({
          ...prev,
          firmware: kv.fw || prev.firmware,
          chipSerial: kv.sn || prev.chipSerial,
          nvsConfigured: kv.auth ? kv.auth === "1" : prev.nvsConfigured,
          nvsAuthLabel: kv.auth
            ? kv.auth === "1"
              ? "Provisioned"
              : "Not provisioned"
            : prev.nvsAuthLabel,
        }));
      } else if (pocLine.startsWith("@POC DEVICE_INFO ")) {
        const kv = parseKvLine(pocLine);
        updateUsbInfo((prev) => ({
          ...prev,
          deviceId: kv.device_id || prev.deviceId,
          firmware: kv.fw || prev.firmware,
          chipSerial: kv.sn || prev.chipSerial,
        }));
        applyDetectedDeviceId(kv.device_id);
      } else if (pocLine.startsWith("@POC AUTH ")) {
        const kv = parseKvLine(pocLine);
        const configured = kv.configured === "true";
        updateUsbInfo((prev) => ({
          ...prev,
          nvsConfigured: configured,
          nvsAuthLabel: configured ? `Configured (${kv.preview || "OK"})` : "Not configured",
        }));
        applyDetectedDeviceId(kv.device_id);
      } else if (pocLine.startsWith("@POC OK TOKEN_CLEARED")) {
        updateUsbInfo((prev) => ({
          ...prev,
          nvsConfigured: false,
          nvsAuthLabel: "Not configured",
        }));
      } else if (pocLine.startsWith("@POC OK TOKEN_SET")) {
        updateUsbInfo((prev) => ({
          ...prev,
          nvsConfigured: true,
        }));
      } else {
        const passive = extractPassiveBootInfo(line);
        if (passive.firmware || passive.nvsConfigured !== undefined || passive.chipSerial) {
          updateUsbInfo((prev) => ({
            ...prev,
            firmware:
              passive.firmware && (!prev.firmware || prev.firmware === "No Firmware Detected")
                ? passive.firmware
                : prev.firmware,
            nvsConfigured:
              prev.nvsConfigured === null && passive.nvsConfigured !== undefined
                ? passive.nvsConfigured
                : prev.nvsConfigured,
            nvsAuthLabel:
              prev.nvsConfigured === null && passive.nvsConfigured !== undefined
                ? passive.nvsConfigured
                  ? "Provisioned"
                  : "Not configured"
                : prev.nvsAuthLabel,
            chipSerial: passive.chipSerial && !prev.chipSerial ? passive.chipSerial : prev.chipSerial,
          }));
        }
        if (passive.deviceId) {
          applyDetectedDeviceId(passive.deviceId);
        }
        if (needsFollowupRef.current && passive.shouldTriggerFollowup) {
          setTimeout(() => void runFollowupUsbProbe(), 120);
        }
      }

      const matchText = pocLine || line;
      for (let i = lineWaitersRef.current.length - 1; i >= 0; i--) {
        const waiter = lineWaitersRef.current[i];
        if (waiter.predicate(matchText)) {
          lineWaitersRef.current.splice(i, 1);
          clearTimeout(waiter.timer);
          waiter.resolve(matchText);
        }
      }
    },
    [
      appendSerialLog,
      applyDetectedDeviceId,
      markFleetFirmwareDetected,
      openBlankModal,
      runFollowupUsbProbe,
      scheduleReadyProbe,
      updateUsbInfo,
    ],
  );

  const disconnect = useCallback(
    async (toastMsg: string | null = null) => {
      if (disconnectingRef.current) return;
      disconnectingRef.current = true;
      readAbortRef.current = true;

      if (probeTimerRef.current) {
        clearTimeout(probeTimerRef.current);
        probeTimerRef.current = null;
      }
      probeReadyCbRef.current = null;
      needsFollowupRef.current = false;
      setProbing(false);

      for (const waiter of lineWaitersRef.current.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("USB disconnected."));
      }

      try {
        await readerRef.current?.cancel();
      } catch {}
      try {
        await writerRef.current?.close();
      } catch {}
      try {
        writerRef.current?.releaseLock();
      } catch {}
      try {
        await portRef.current?.close();
      } catch {}

      readerRef.current = null;
      writerRef.current = null;
      portRef.current = null;
      disconnectingRef.current = false;

      fleetDetectedRef.current = false;
      appBootSeenRef.current = false;
      unflashedRef.current = false;
      setUnflashed(false);
      setBlankModalOpen(false);
      setBlankModalReason("");
      setConnected(false);
      setSerialLines([]);
      updateUsbInfo(INITIAL_USB_INFO);

      if (toastMsg) {
        showToast(toastMsg, "ok");
      }
    },
    [updateUsbInfo],
  );

  const readLoop = useCallback(async () => {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!readAbortRef.current && portRef.current?.readable) {
        const reader = portRef.current.readable.getReader();
        readerRef.current = reader;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value) continue;
            buffer += decoder.decode(value, { stream: true });
            let nl: number;
            while ((nl = buffer.indexOf("\n")) !== -1) {
              const line = buffer.slice(0, nl).replace(/\r/g, "").trim();
              buffer = buffer.slice(nl + 1);
              if (line) handleIncomingSerialLine(line);
            }
          }
        } finally {
          reader.releaseLock();
          readerRef.current = null;
        }
      }
      if (!readAbortRef.current) {
        await disconnect("ESP32 USB disconnected — serial logs cleared.");
      }
    } catch {
      if (!readAbortRef.current) {
        await disconnect("ESP32 USB disconnected — serial logs cleared.");
      }
    }
  }, [disconnect, handleIncomingSerialLine]);

  const probeConnectedEsp32 = useCallback(async () => {
    if (!portRef.current || unflashedRef.current) return;
    let boardBusy = false;
    try {
      try {
        await sendSerialCommand("PING", "@POC PONG", 3000, 1);
      } catch (err) {
        if (!portRef.current || unflashedRef.current) return;
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("Timed out")) {
          if (fleetDetectedRef.current || appBootSeenRef.current) {
            boardBusy = true;
            needsFollowupRef.current = true;
            appendSerialLog(
              "[WebSerial] ESP32 booting / busy in 4G init; waiting for @POC READY or LOOP_READY...",
            );
          } else {
            appendSerialLog("[WebSerial] No @POC response or Fleet Tracker markers detected.");
            openBlankModal("No @POC response or Fleet Tracker boot logs within probe window.");
            return;
          }
        } else {
          appendSerialLog(`[WebSerial PING] ${message}`);
        }
      }

      if (!boardBusy && portRef.current && !unflashedRef.current) {
        try {
          await sendSerialCommand("DEVICE_INFO", "@POC DEVICE_INFO", 3500, 1);
        } catch (err) {
          if (portRef.current) {
            const message = err instanceof Error ? err.message : String(err);
            appendSerialLog(`[WebSerial DEVICE_INFO] ${message}`);
          }
        }
        if (portRef.current) {
          try {
            await sendSerialCommand("AUTH_STATUS", "@POC AUTH", 3500, 1);
          } catch (err) {
            if (portRef.current) {
              const message = err instanceof Error ? err.message : String(err);
              appendSerialLog(`[WebSerial AUTH_STATUS] ${message}`);
            }
          }
        }
      }

      if (portRef.current && !unflashedRef.current && onSyncDevicesRef.current) {
        try {
          const dbSync = onSyncDevicesRef.current();
          setProbing(false);
          await dbSync;
        } catch (err) {
          if (portRef.current) {
            const message = err instanceof Error ? err.message : String(err);
            showToast(`USB connected, but DB lookup failed: ${message}`, "err");
          }
        }
      }
    } finally {
      setProbing(false);
    }
  }, [appendSerialLog, openBlankModal, sendSerialCommand]);

  const connect = useCallback(async () => {
    if (typeof navigator === "undefined" || !("serial" in navigator) || !navigator.serial) {
      showToast(
        "Web Serial is only supported in Chrome / Edge over http://localhost or https://.",
        "err",
      );
      return;
    }

    try {
      const port = await navigator.serial.requestPort({ filters: ESP32_SERIAL_FILTERS });
      await port.open({ baudRate: SERIAL_BAUD_RATE });

      portRef.current = port;
      readAbortRef.current = false;
      disconnectingRef.current = false;
      fleetDetectedRef.current = false;
      appBootSeenRef.current = false;
      unflashedRef.current = false;
      needsFollowupRef.current = false;

      setUnflashed(false);
      setBlankModalOpen(false);
      setProbing(true);
      setConnected(true);
      setSerialLines([]);

      writerRef.current = port.writable?.getWriter() ?? null;
      void readLoop();

      appendSerialLog("[WebSerial] Connected at 115200 baud. Probing ESP32...");
      let started = false;
      const startProbe = () => {
        if (started || !portRef.current || unflashedRef.current) return;
        started = true;
        if (probeTimerRef.current) {
          clearTimeout(probeTimerRef.current);
          probeTimerRef.current = null;
        }
        probeReadyCbRef.current = null;
        void probeConnectedEsp32();
      };
      probeReadyCbRef.current = startProbe;
      probeTimerRef.current = setTimeout(startProbe, 1700);
    } catch (err) {
      await disconnect();
      if (err instanceof Error && err.name !== "NotFoundError") {
        showToast(`USB connect failed: ${err.message}`, "err");
      }
    }
  }, [appendSerialLog, disconnect, probeConnectedEsp32, readLoop]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serial" in navigator) || !navigator.serial) {
      return;
    }
    const serial = navigator.serial;
    const onDisconnect = (event: Event) => {
      if (portRef.current && event.target === portRef.current) {
        void disconnect("ESP32 USB disconnected — serial logs cleared.");
      }
    };
    serial.addEventListener("disconnect", onDisconnect);
    return () => {
      serial.removeEventListener("disconnect", onDisconnect);
    };
  }, [disconnect]);

  const writeNvsToken = useCallback(
    async (token: string): Promise<string> => {
      const setReply = await sendSerialCommand(`SET_TOKEN ${token}`, "@POC OK TOKEN_SET", 7000);
      await sendSerialCommand("AUTH_STATUS", "@POC AUTH", 5000);
      return setReply;
    },
    [sendSerialCommand],
  );

  const clearNvsToken = useCallback(async () => {
    await sendSerialCommand("CLEAR_TOKEN", "@POC OK TOKEN_CLEARED", 5000);
    await sendSerialCommand("AUTH_STATUS", "@POC AUTH", 5000);
  }, [sendSerialCommand]);

  const isMatchedUsbConnected = useCallback(
    (deviceId: string) =>
      Boolean(connected && writerRef.current && deviceId && usbInfo.deviceId === deviceId),
    [connected, usbInfo.deviceId],
  );

  const canAutoWriteUsb = useCallback(
    (deviceId: string) =>
      Boolean(
        connected &&
          writerRef.current &&
          !unflashed &&
          (!usbInfo.deviceId || usbInfo.deviceId === deviceId),
      ),
    [connected, unflashed, usbInfo.deviceId],
  );

  const status: UsbConnectionStatus = !connected
    ? "disconnected"
    : probing
      ? "probing"
      : unflashed
        ? "no_firmware"
        : "connected";

  return {
    connected,
    probing,
    unflashed,
    status,
    usbControlsReady: connected && !probing && !unflashed,
    usbInfo,
    serialLines,
    blankModalOpen,
    blankModalReason,
    connect,
    disconnect,
    clearLogs,
    closeBlankModal,
    writeNvsToken,
    clearNvsToken,
    isMatchedUsbConnected,
    canAutoWriteUsb,
  };
}
