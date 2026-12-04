"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface SerialLogCardProps {
  connected: boolean;
  probing: boolean;
  dbLoading: boolean;
  serialLines: string[];
  onClearLogs: () => void;
}

export function SerialLogCard({
  connected,
  probing,
  dbLoading,
  serialLines,
  onClearLogs,
}: SerialLogCardProps) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const showBusySkeleton = probing || (connected && dbLoading);

  useEffect(() => {
    const el = preRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [serialLines]);

  const logContent =
    serialLines.length > 0
      ? serialLines.join("\n")
      : connected
        ? ""
        : "Waiting for USB connection...";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-base">2. Live USB Serial Log</CardTitle>
        <Button type="button" variant="ghost" size="sm" onClick={onClearLogs}>
          Clear Logs
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {showBusySkeleton && (
          <div className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-3">
            <p className="text-xs text-muted-foreground">
              Probing ESP32 over USB and syncing state...
            </p>
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        )}
        <pre
          ref={preRef}
          className="h-56 overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-black/70 p-3 font-mono text-xs leading-relaxed text-emerald-300"
        >
          {logContent}
        </pre>
      </CardContent>
    </Card>
  );
}
