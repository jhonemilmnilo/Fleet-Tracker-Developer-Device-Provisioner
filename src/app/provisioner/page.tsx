"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Topbar } from "@/components/layout/Topbar";
import { BlankBoardModal } from "@/components/provisioner/BlankBoardModal";
import { DevicesTableCard } from "@/components/provisioner/DevicesTableCard";
import { IssueTokenCard } from "@/components/provisioner/IssueTokenCard";
import { SerialLogCard } from "@/components/provisioner/SerialLogCard";
import { UsbConnectionCard } from "@/components/provisioner/UsbConnectionCard";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useDevices } from "@/hooks/useDevices";
import { useEsp32Serial } from "@/hooks/useEsp32Serial";
import { showToast } from "@/lib/auth/session";
import type { DeviceCredential } from "@/types/device";

export default function ProvisionerPage() {
  const [deviceIdInput, setDeviceIdInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [pendingUsbToken, setPendingUsbToken] = useState<string | null>(null);
  const [displayedToken, setDisplayedToken] = useState<string | null>(null);
  const [issuedDeviceId, setIssuedDeviceId] = useState<string | null>(null);
  const [cliHint, setCliHint] = useState("");
  const [issuedTokensByDevice, setIssuedTokensByDevice] = useState<Record<string, string>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = sessionStorage.getItem("fleet_issued_tokens_v1");
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (!displayedToken) return;
    const timer = setTimeout(() => {
      setDisplayedToken(null);
      setCliHint("");
    }, 5000);
    return () => clearTimeout(timer);
  }, [displayedToken]);

  const lastAutoFilledRef = useRef<string | null>(null);
  const prevUsbDeviceIdRef = useRef<string | null>(null);
  const disconnectRef = useRef<((msg?: string | null) => Promise<void>) | null>(null);
  const initialFetchDoneRef = useRef(false);

  const { session, checked, signOutAndRedirect, handleApiError } = useAdminAuth(async () => {
    if (disconnectRef.current) {
      await disconnectRef.current();
    }
  });

  const {
    dbLoading,
    loadFailed,
    listData,
    deviceFilter,
    setDeviceFilter,
    activeCredByDevice,
    vehicleByDevice,
    filteredCredentials,
    refreshDevices,
    issueToken,
    revokeCredential,
  } = useDevices(session?.jwt, handleApiError);

  const handleDetectedDeviceId = useCallback((devId: string) => {
    setDeviceIdInput((current) => {
      const trimmed = current.trim();
      if (!trimmed || trimmed === lastAutoFilledRef.current) {
        lastAutoFilledRef.current = devId;
        return devId;
      }
      return current;
    });
  }, []);

  const syncDevicesAfterProbe = useCallback(async () => {
    await refreshDevices();
  }, [refreshDevices]);

  const serial = useEsp32Serial({
    onDetectedDeviceId: handleDetectedDeviceId,
    onSyncDevicesAfterProbe: syncDevicesAfterProbe,
  });

  useEffect(() => {
    disconnectRef.current = serial.disconnect;
  }, [serial.disconnect]);

  // Clear auto-filled device ID when USB disconnects
  useEffect(() => {
    if (serial.usbInfo.deviceId) {
      prevUsbDeviceIdRef.current = serial.usbInfo.deviceId;
    } else if (!serial.connected) {
      const prevUsbId = prevUsbDeviceIdRef.current;
      const prevAutoId = lastAutoFilledRef.current;
      setDeviceIdInput((current) => {
        const trimmed = current.trim();
        if (trimmed && (trimmed === prevAutoId || trimmed === prevUsbId)) {
          return "";
        }
        return current;
      });
      lastAutoFilledRef.current = null;
      prevUsbDeviceIdRef.current = null;
    }
  }, [serial.connected, serial.usbInfo.deviceId]);

  useEffect(() => {
    if (checked && session?.jwt && !initialFetchDoneRef.current) {
      initialFetchDoneRef.current = true;
      refreshDevices().catch((err) => {
        const message = err instanceof Error ? err.message : "Failed to load devices.";
        showToast(message, "err");
      });
    }
  }, [checked, refreshDevices, session?.jwt]);

  const revokeDeviceCredential = useCallback(
    async ({ credId, deviceId }: { credId: string; deviceId: string }): Promise<boolean> => {
      const matchedUsb = serial.isMatchedUsbConnected(deviceId);
      const confirmMsg = matchedUsb
        ? `Revoke credential for ${deviceId}?\n\nThis will revoke the token in Supabase DB AND automatically clear the NVS token on the connected ESP32.`
        : `Revoke active DB credential for ${deviceId}?\n\nDevice uploads using the old token will immediately receive HTTP 401.`;

      if (!window.confirm(confirmMsg)) {
        return false;
      }

      await revokeCredential(credId);

      if (issuedDeviceId === deviceId) {
        setPendingUsbToken(null);
        setDisplayedToken(null);
        setIssuedDeviceId(null);
        setCliHint("");
      }

      let usbClearErr: Error | null = null;
      if (matchedUsb) {
        try {
          await serial.clearNvsToken();
        } catch (err) {
          usbClearErr = err instanceof Error ? err : new Error(String(err));
        }
      }

      await refreshDevices();

      if (usbClearErr) {
        showToast(
          `Revoked ${deviceId} in DB (4G uploads will get HTTP 401), but ESP32 NVS clear failed: ${usbClearErr.message}`,
          "err",
        );
      } else if (matchedUsb) {
        showToast(`Revoked ${deviceId} in DB and cleared token from ESP32 NVS.`, "ok");
      } else {
        showToast(`Revoked active credential for ${deviceId} in DB.`, "ok");
      }

      return true;
    },
    [issuedDeviceId, refreshDevices, revokeCredential, serial],
  );

  const handleIssueSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const deviceId = deviceIdInput.trim();
    const label = labelInput.trim();
    if (!deviceId) return;

    if (activeCredByDevice.has(deviceId)) {
      const ok = window.confirm(
        `${deviceId} already has an active credential in Supabase.\n\nIssuing a new token will immediately revoke the old token (4G uploads fail with HTTP 401 until you write the new token to ESP32 NVS).\n\nRotate and issue a new token?`,
      );
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      const res = await issueToken(deviceId, label);
      setPendingUsbToken(res.token);
      setDisplayedToken(res.token);
      setIssuedDeviceId(deviceId);
      setIssuedTokensByDevice((prev) => {
        const next = { ...prev, [deviceId]: res.token };
        try {
          sessionStorage.setItem("fleet_issued_tokens_v1", JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });

      const canAutoWrite = serial.canAutoWriteUsb(deviceId);
      let usbWriteErr: Error | null = null;

      if (canAutoWrite) {
        try {
          await serial.writeNvsToken(res.token);
          setPendingUsbToken(null);
          setCliHint("");
        } catch (err) {
          usbWriteErr = err instanceof Error ? err : new Error(String(err));
          setCliHint(
            `CLI fallback: python3 docs/tools/serial_poc_test.py provision-token --device-id ${deviceId} --token ${res.token}`,
          );
        }
      } else {
        setCliHint(
          `USB not connected — CLI fallback: python3 docs/tools/serial_poc_test.py provision-token --device-id ${deviceId} --token ${res.token}`,
        );
      }

      await refreshDevices();

      if (canAutoWrite && !usbWriteErr) {
        showToast(`Issued token for ${deviceId} in DB & saved to ESP32 NVS!`, "ok");
      } else if (usbWriteErr) {
        showToast(`Issued in DB, but ESP32 NVS write failed: ${usbWriteErr.message}`, "warn");
      } else {
        showToast(
          `Issued token in DB for ${deviceId}. Connect ESP32 USB to write to NVS.`,
          "warn",
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to issue token.";
      showToast(message, "err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeSelected = async () => {
    const deviceId = deviceIdInput.trim();
    const activeCred = activeCredByDevice.get(deviceId);
    if (!activeCred) return;

    setSubmitting(true);
    try {
      await revokeDeviceCredential({ credId: activeCred.id, deviceId });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to revoke credential.";
      showToast(message, "err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeRow = async (cred: DeviceCredential): Promise<boolean> => {
    try {
      const ok = await revokeDeviceCredential({ credId: cred.id, deviceId: cred.device_id });
      if (ok) {
        setIssuedTokensByDevice((prev) => {
          const next = { ...prev };
          delete next[cred.device_id];
          try {
            sessionStorage.setItem("fleet_issued_tokens_v1", JSON.stringify(next));
          } catch {
            // Ignore storage quota errors
          }
          return next;
        });
      }
      return ok;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to revoke credential.";
      showToast(message, "err");
      return false;
    }
  };

  const handleWriteUsb = async () => {
    if (!pendingUsbToken) return;
    setSubmitting(true);
    try {
      await serial.writeNvsToken(pendingUsbToken);
      setPendingUsbToken(null);
      setCliHint("");
      showToast("Token saved to ESP32 NVS cleanly!", "ok");
    } catch (err) {
      const message = err instanceof Error ? err.message : "USB write failed.";
      showToast(`USB write failed: ${message}`, "err");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyToken = async () => {
    const tok = displayedToken || pendingUsbToken;
    if (!tok) return;
    await navigator.clipboard.writeText(tok);
    showToast("Token copied to clipboard.", "ok");
  };

  const handleRefresh = () => {
    refreshDevices().catch((err) => {
      const message = err instanceof Error ? err.message : "Failed to refresh devices.";
      showToast(message, "err");
    });
  };

  if (!checked || !session) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">Loading session...</p>
      </main>
    );
  }

  const trimmedDeviceId = deviceIdInput.trim();
  const activeCred = trimmedDeviceId ? activeCredByDevice.get(trimmedDeviceId) : undefined;
  const combinedBusy = dbLoading || serial.probing;

  return (
    <div className="min-h-screen flex flex-col">
      <Topbar
        usbStatus={serial.status}
        adminEmail={session.adminEmail}
        onSignOut={() => void signOutAndRedirect("Signed out.", "ok")}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-6 py-6">
        <UsbConnectionCard
          connected={serial.connected}
          probing={serial.probing}
          usbInfo={serial.usbInfo}
          onConnect={() => void serial.connect()}
          onDisconnect={() =>
            void serial.disconnect("Disconnected from ESP32 — serial logs cleared.")
          }
        />

        <SerialLogCard
          connected={serial.connected}
          probing={serial.probing}
          dbLoading={dbLoading}
          serialLines={serial.serialLines}
          onClearLogs={serial.clearLogs}
        />

        <IssueTokenCard
          deviceId={deviceIdInput}
          label={labelInput}
          onDeviceIdChange={setDeviceIdInput}
          onLabelChange={setLabelInput}
          activeCred={activeCred}
          matchedUsb={serial.isMatchedUsbConnected(trimmedDeviceId)}
          nvsConfigured={serial.usbInfo.nvsConfigured}
          usbConnected={serial.connected}
          usbUnflashed={serial.unflashed}
          usbControlsReady={serial.usbControlsReady}
          busy={combinedBusy}
          submitting={submitting}
          displayedToken={displayedToken}
          pendingUsbToken={pendingUsbToken}
          cliHint={cliHint}
          onIssueSubmit={(e) => void handleIssueSubmit(e)}
          onRevokeSelected={() => void handleRevokeSelected()}
          onWriteUsb={() => void handleWriteUsb()}
          onCopyToken={() => void handleCopyToken()}
        />

        <DevicesTableCard
          listData={listData}
          filteredCredentials={filteredCredentials}
          vehicleByDevice={vehicleByDevice}
          deviceFilter={deviceFilter}
          onFilterChange={setDeviceFilter}
          busy={combinedBusy}
          loadFailed={loadFailed}
          issuedTokensByDevice={issuedTokensByDevice}
          onCopyTokenValue={async (tok) => {
            await navigator.clipboard.writeText(tok);
            showToast("Token copied to clipboard.", "ok");
          }}
          onRefresh={handleRefresh}
          onRevokeRow={handleRevokeRow}
        />
      </main>

      <BlankBoardModal
        open={serial.blankModalOpen}
        reasonText={serial.blankModalReason}
        onKeepOpen={serial.closeBlankModal}
        onDisconnectNow={() => {
          serial.closeBlankModal();
          void serial.disconnect("USB disconnected — ready to upload firmware in Arduino IDE.");
        }}
      />
    </div>
  );
}
