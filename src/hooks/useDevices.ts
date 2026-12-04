"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  issueDeviceToken,
  listDevices,
  revokeDeviceCredential,
} from "@/lib/api/adminClient";
import type {
  DeviceCredential,
  DeviceFilter,
  DeviceListResponse,
  VehicleSummary,
} from "@/types/device";

export function useDevices(
  jwt: string | null | undefined,
  onUnauthorized?: (err: unknown) => Promise<boolean>,
) {
  const [dbLoading, setDbLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [listData, setListData] = useState<DeviceListResponse | null>(null);
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>("active");
  const busyCountRef = useRef(0);

  const withDbLoading = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    busyCountRef.current += 1;
    setDbLoading(true);
    try {
      return await fn();
    } finally {
      busyCountRef.current = Math.max(0, busyCountRef.current - 1);
      setDbLoading(busyCountRef.current > 0);
    }
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!jwt) return;
    return withDbLoading(async () => {
      try {
        const data = await listDevices(jwt);
        setListData(data);
        setLoadFailed(false);
        return data;
      } catch (err) {
        const handled = onUnauthorized ? await onUnauthorized(err) : false;
        if (!handled) {
          setLoadFailed(true);
        }
        throw err;
      }
    });
  }, [jwt, onUnauthorized, withDbLoading]);

  const issueToken = useCallback(
    async (deviceId: string, label: string) => {
      if (!jwt) throw new Error("Session missing.");
      return withDbLoading(() => issueDeviceToken(jwt, deviceId, label));
    },
    [jwt, withDbLoading],
  );

  const revokeCredential = useCallback(
    async (credId: string) => {
      if (!jwt) throw new Error("Session missing.");
      return withDbLoading(() => revokeDeviceCredential(jwt, credId));
    },
    [jwt, withDbLoading],
  );

  const activeCredByDevice = useMemo(() => {
    const map = new Map<string, DeviceCredential>();
    for (const c of listData?.credentials ?? []) {
      if (c.is_active) {
        map.set(c.device_id, c);
      }
    }
    return map;
  }, [listData]);

  const vehicleByDevice = useMemo(() => {
    const map = new Map<string, VehicleSummary>();
    for (const v of listData?.vehicles ?? []) {
      const key = v.device_id || v.deviceId;
      if (key) map.set(key, v);
    }
    return map;
  }, [listData]);

  const filteredCredentials = useMemo(() => {
    const creds = listData?.credentials ?? [];
    return creds.filter((c) => {
      const active = Boolean(c.is_active);
      if (deviceFilter === "active") return active;
      if (deviceFilter === "revoked") return !active;
      return true;
    });
  }, [deviceFilter, listData]);

  return {
    dbLoading,
    loadFailed,
    listData,
    deviceFilter,
    setDeviceFilter,
    activeCredByDevice,
    vehicleByDevice,
    filteredCredentials,
    withDbLoading,
    refreshDevices,
    issueToken,
    revokeCredential,
  };
}
