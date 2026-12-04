"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatTimestamp } from "@/lib/utils/format";
import type {
  DeviceCredential,
  DeviceFilter,
  DeviceListResponse,
  VehicleSummary,
} from "@/types/device";

interface DevicesTableCardProps {
  listData: DeviceListResponse | null;
  filteredCredentials: DeviceCredential[];
  vehicleByDevice: Map<string, VehicleSummary>;
  deviceFilter: DeviceFilter;
  onFilterChange: (filter: DeviceFilter) => void;
  busy: boolean;
  loadFailed: boolean;
  issuedTokensByDevice: Record<string, string>;
  onCopyTokenValue: (token: string) => Promise<void> | void;
  onRefresh: () => void;
  onRevokeRow: (cred: DeviceCredential) => Promise<boolean>;
}

export function DevicesTableCard({
  listData,
  filteredCredentials,
  vehicleByDevice,
  deviceFilter,
  onFilterChange,
  busy,
  loadFailed,
  issuedTokensByDevice,
  onCopyTokenValue,
  onRefresh,
  onRevokeRow,
}: DevicesTableCardProps) {
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [selectedCred, setSelectedCred] = useState<DeviceCredential | null>(null);

  const handleRevoke = async (cred: DeviceCredential) => {
    setRevokingId(cred.id);
    try {
      await onRevokeRow(cred);
    } finally {
      setRevokingId(null);
    }
  };

  const renderRows = () => {
    if (busy) {
      return [0, 1, 2].map((idx) => (
        <TableRow key={idx}>
          <TableCell onClick={(e) => e.stopPropagation()}><Skeleton className="h-4 w-28" /></TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}><Skeleton className="h-4 w-32" /></TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}><Skeleton className="h-4 w-32" /></TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}><Skeleton className="h-4 w-36" /></TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}><Skeleton className="h-7 w-16" /></TableCell>
        </TableRow>
      ));
    }

    if (loadFailed && !listData) {
      return (
        <TableRow>
          <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
            Failed to load devices from DB. Click Refresh List to retry.
          </TableCell>
        </TableRow>
      );
    }

    if (!listData) {
      return (
        <TableRow>
          <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
            Click Refresh List to load registered devices.
          </TableCell>
        </TableRow>
      );
    }

    if (listData.credentials.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
            No credentials registered yet.
          </TableCell>
        </TableRow>
      );
    }

    if (filteredCredentials.length === 0) {
      const emptyLabel =
        deviceFilter === "active"
          ? "No active credentials found."
          : deviceFilter === "revoked"
            ? "No revoked credentials found."
            : "No credentials registered yet.";
      return (
        <TableRow>
          <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
            {emptyLabel}
          </TableCell>
        </TableRow>
      );
    }

    return filteredCredentials.map((cred) => {
      const v = vehicleByDevice.get(cred.device_id);
      const active = Boolean(cred.is_active);

      return (
        <TableRow
          key={cred.id}
          className="cursor-pointer transition-colors hover:bg-muted/50"
          onClick={() => setSelectedCred(cred)}
        >
          <TableCell className="font-semibold">{cred.device_id}</TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}>{cred.label || "—"}</TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}>
            {active ? (
              <Badge variant="outline" className="border-emerald-500/50 bg-emerald-500/15 text-emerald-300">
                Active
              </Badge>
            ) : (
              <Badge variant="outline" className="border-red-500/50 bg-red-500/15 text-red-300">
                Revoked
              </Badge>
            )}
          </TableCell>
          <TableCell className="text-xs text-muted-foreground">
            {formatTimestamp(cred.last_seen_at)}
          </TableCell>
          <TableCell className="text-xs">
            {v ? (
              <span>
                {v.online ? "Online" : "Offline"} | Bat {v.battery ?? "?"}% | {v.status || "—"}
              </span>
            ) : (
              <span className="text-muted-foreground">No telemetry row yet</span>
            )}
          </TableCell>
          <TableCell onClick={(e) => e.stopPropagation()}>
            {active ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={revokingId === cred.id}
                onClick={() => void handleRevoke(cred)}
              >
                Revoke
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </TableCell>
        </TableRow>
      );
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-base">
          4. Registered Devices (<code>device_credentials</code> + <code>vehicles</code>)
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={deviceFilter}
            onValueChange={(val) => onFilterChange((val as DeviceFilter) || "active")}
          >
            <SelectTrigger className="w-32" aria-label="Filter credentials">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="revoked">Revoked</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button" variant="secondary" disabled={busy} onClick={onRefresh}>
            Refresh List
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Device ID</TableHead>
                <TableHead>Label</TableHead>
                <TableHead>Credential</TableHead>
                <TableHead>Last Auth Ping</TableHead>
                <TableHead>Vehicle / Telemetry</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>{renderRows()}</TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={Boolean(selectedCred)} onOpenChange={(open) => !open && setSelectedCred(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Device Token — {selectedCred?.device_id}</DialogTitle>
            <DialogDescription>
              {selectedCred?.label ? `${selectedCred.label} • ` : ""}
              {selectedCred?.is_active ? "Active credential" : "Revoked credential"}
            </DialogDescription>
          </DialogHeader>

          {selectedCred && selectedCred.is_active && issuedTokensByDevice[selectedCred.device_id] ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Copy this device token below:
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all rounded bg-black/50 px-3 py-2 font-mono text-xs text-emerald-300">
                  {issuedTokensByDevice[selectedCred.device_id]}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    void onCopyTokenValue(issuedTokensByDevice[selectedCred.device_id])
                  }
                >
                  Copy
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {selectedCred && !selectedCred.is_active
                ? "This credential has been revoked. Issue a new token in Card 3 to generate an active token."
                : "Raw token is only available during the session it was issued (only its SHA-256 hash is stored in the database). Re-issue a token in Card 3 to generate a new copyable token."}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setSelectedCred(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
