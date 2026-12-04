"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { UsbConnectionStatus } from "@/types/serial";

interface TopbarProps {
  usbStatus: UsbConnectionStatus;
  adminEmail: string | null;
  onSignOut: () => void;
}

export function Topbar({ usbStatus, adminEmail, onSignOut }: TopbarProps) {
  const usbBadge = (() => {
    switch (usbStatus) {
      case "probing":
        return (
          <Badge variant="outline" className="border-amber-500/50 bg-amber-500/15 text-amber-300">
            USB: Probing...
          </Badge>
        );
      case "no_firmware":
        return (
          <Badge variant="outline" className="border-amber-500/50 bg-amber-500/15 text-amber-300">
            USB: No Firmware
          </Badge>
        );
      case "connected":
        return (
          <Badge variant="outline" className="border-emerald-500/50 bg-emerald-500/15 text-emerald-300">
            USB: Connected (115200)
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="text-muted-foreground">
            USB: Disconnected
          </Badge>
        );
    }
  })();

  return (
    <header className="border-b border-border bg-card/60 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl">
            Fleet Tracker — Developer Device Provisioner
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {usbBadge}
          <Badge variant="outline" className="border-emerald-500/50 bg-emerald-500/15 text-emerald-300">
            {adminEmail ? `Admin: ${adminEmail}` : "Admin: Checking..."}
          </Badge>
          <Button type="button" variant="ghost" size="sm" onClick={onSignOut}>
            Sign Out
          </Button>
        </div>
      </div>
    </header>
  );
}
