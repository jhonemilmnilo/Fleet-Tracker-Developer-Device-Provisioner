"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { UsbDeviceInfo } from "@/types/serial";

interface UsbConnectionCardProps {
  connected: boolean;
  probing: boolean;
  usbInfo: UsbDeviceInfo;
  onConnect: () => void;
  onDisconnect: () => void;
}

export function UsbConnectionCard({
  connected,
  probing,
  usbInfo,
  onConnect,
  onDisconnect,
}: UsbConnectionCardProps) {
  const summaryItems = [
    { label: "Detected Device ID", value: usbInfo.deviceId || "—" },
    { label: "Firmware", value: usbInfo.firmware || "—" },
    { label: "NVS Token Status", value: usbInfo.nvsAuthLabel || "—" },
    { label: "Chip Serial", value: usbInfo.chipSerial || "—" },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">1. ESP32-S3 USB Connection (Web Serial)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {!connected ? (
            <Button type="button" onClick={onConnect}>
              Connect ESP32 (USB)
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={onDisconnect}>
              Disconnect
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {summaryItems.map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-border bg-muted/40 p-3 space-y-1"
            >
              <span className="block text-xs text-muted-foreground">{item.label}</span>
              {probing ? (
                <Skeleton className="h-5 w-28" />
              ) : (
                <strong className="block truncate font-mono text-sm">{item.value}</strong>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
