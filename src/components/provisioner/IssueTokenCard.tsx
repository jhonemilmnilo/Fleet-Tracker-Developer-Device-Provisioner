"use client";

import type { FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import type { DeviceCredential } from "@/types/device";

interface IssueTokenCardProps {
  deviceId: string;
  label: string;
  onDeviceIdChange: (val: string) => void;
  onLabelChange: (val: string) => void;
  activeCred: DeviceCredential | undefined;
  matchedUsb: boolean;
  nvsConfigured: boolean | null;
  usbConnected: boolean;
  usbUnflashed: boolean;
  usbControlsReady: boolean;
  busy: boolean;
  submitting: boolean;
  displayedToken: string | null;
  pendingUsbToken: string | null;
  cliHint: string;
  onIssueSubmit: (e: FormEvent) => void;
  onRevokeSelected: () => void;
  onWriteUsb: () => void;
  onCopyToken: () => void;
}

export function IssueTokenCard({
  deviceId,
  label,
  onDeviceIdChange,
  onLabelChange,
  activeCred,
  matchedUsb,
  nvsConfigured,
  usbConnected,
  usbUnflashed,
  usbControlsReady,
  busy,
  submitting,
  displayedToken,
  pendingUsbToken,
  cliHint,
  onIssueSubmit,
  onRevokeSelected,
  onWriteUsb,
  onCopyToken,
}: IssueTokenCardProps) {
  const trimmedId = deviceId.trim();

  const statusBanner = (() => {
    if (!trimmedId) return null;
    if (!activeCred) {
      return {
        variant: "ok" as const,
        text: `No active token in DB for ${trimmedId}. Ready to issue a new token.`,
      };
    }
    if (matchedUsb && nvsConfigured === false) {
      return {
        variant: "warn" as const,
        text: `${trimmedId} already has an active token in DB, but this ESP32's NVS is not configured. Click "Rotate / Re-issue Token" to provision a new token, or "Revoke Token" to deactivate it.`,
      };
    }
    if (matchedUsb && nvsConfigured === true) {
      return {
        variant: "warn" as const,
        text: `${trimmedId} already has an active token in DB and is configured on this ESP32. Re-issuing rotates the token; clicking "Revoke Token" revokes in DB and automatically clears NVS on this ESP32.`,
      };
    }
    const note = activeCred.label ? ` (${activeCred.label})` : "";
    return {
      variant: "warn" as const,
      text: `${trimmedId}${note} already has an active token in DB. Re-issuing rotates it and revokes the previous token immediately.`,
    };
  })();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">3. Register Device &amp; Issue Token</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {busy ? (
          <div className="space-y-3 rounded-md border border-border/60 bg-muted/30 p-4">
            <p className="text-xs text-muted-foreground">
              Checking connected ESP32 &amp; querying Supabase database...
            </p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : (
          <div className="space-y-3">
            <form onSubmit={onIssueSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
              <div className="space-y-1.5 md:col-span-4">
                <Label htmlFor="issue-device-id">Device ID</Label>
                <Input
                  id="issue-device-id"
                  type="text"
                  required
                  pattern="[A-Za-z0-9_-]{3,64}"
                  placeholder="FLEET-930806"
                  value={deviceId}
                  onChange={(e) => onDeviceIdChange(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 md:col-span-4">
                <Label htmlFor="issue-label">Label / Vehicle Note</Label>
                <Input
                  id="issue-label"
                  type="text"
                  maxLength={100}
                  placeholder="Primary ESP32-S3 Unit"
                  value={label}
                  onChange={(e) => onLabelChange(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap gap-2 md:col-span-4">
                <Button
                  type="submit"
                  disabled={submitting || (usbUnflashed && usbConnected)}
                  className={
                    activeCred
                      ? "bg-amber-600 text-white hover:bg-amber-500"
                      : undefined
                  }
                >
                  Issue a token
                </Button>
                {activeCred && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={submitting}
                    onClick={onRevokeSelected}
                  >
                    Revoke Token
                  </Button>
                )}
              </div>
            </form>

            {statusBanner && (
              <Alert
                className={
                  statusBanner.variant === "ok"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                }
              >
                <AlertDescription className="text-xs leading-relaxed">
                  {statusBanner.text}
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        {displayedToken && (
          <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 break-all rounded bg-black/50 px-3 py-2 font-mono text-xs text-emerald-300">
                &quot;{displayedToken}&quot;
              </code>
              <div className="flex flex-wrap gap-2">
                {pendingUsbToken && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!usbControlsReady}
                    onClick={onWriteUsb}
                  >
                    Write to ESP32 NVS
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={onCopyToken}>
                  Copy
                </Button>
              </div>
            </div>
            {cliHint && (
              <p className="break-all font-mono text-xs text-muted-foreground">{cliHint}</p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
