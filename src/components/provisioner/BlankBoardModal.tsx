"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface BlankBoardModalProps {
  open: boolean;
  reasonText: string;
  onKeepOpen: () => void;
  onDisconnectNow: () => void;
}

export function BlankBoardModal({
  open,
  reasonText,
  onKeepOpen,
  onDisconnectNow,
}: BlankBoardModalProps) {
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onKeepOpen()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-amber-500/50 bg-amber-500/15 text-amber-300">
              No Firmware
            </Badge>
          </div>
          <DialogTitle>No Fleet Tracker Firmware Detected</DialogTitle>
          <DialogDescription>
            The connected ESP32-S3 did not respond with Fleet Tracker firmware markers. Flash the
            sketch in <strong>Arduino IDE</strong> first before issuing a device token:
          </DialogDescription>
        </DialogHeader>

        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Click <strong>Disconnect USB Now</strong> below to release the serial port (
            <code>/dev/ttyACM0</code>).
          </li>
          <li>
            Open <code>docs/Fleet_tracker/Fleet_tracker.ino</code> in <strong>Arduino IDE</strong>.
          </li>
          <li>
            Set <strong>Partition Scheme:</strong>{" "}
            <code>16M Flash (3MB APP/9.9MB FATFS)</code> and{" "}
            <strong>Erase All Flash:</strong> <code>Disabled</code>.
          </li>
          <li>
            Upload the firmware, close Arduino Serial Monitor, and reconnect USB here to assign its
            token.
          </li>
        </ol>

        {reasonText && (
          <p className="rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-muted-foreground">
            {reasonText}
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="ghost" onClick={onKeepOpen}>
            Keep Serial Open
          </Button>
          <Button
            type="button"
            className="bg-amber-600 text-white hover:bg-amber-500"
            onClick={onDisconnectNow}
          >
            Disconnect USB Now
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
