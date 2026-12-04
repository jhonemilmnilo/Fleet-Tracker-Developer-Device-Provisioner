export function parseKvLine(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of line.split(/\s+/)) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx)] = part.slice(idx + 1);
    }
  }
  return out;
}

export function isRomUnflashedBootLine(line: string): boolean {
  const lower = line.toLowerCase();
  return (
    lower.includes("invalid header: 0xffffffff") ||
    lower.includes("waiting for download") ||
    lower.includes("boot:0x0 (download")
  );
}

export function isAppBootMarker(line: string): boolean {
  return (
    line.includes("SPI_FAST_FLASH_BOOT") ||
    line.includes("SPIWP:") ||
    line.includes("mode:DIO") ||
    line.includes("entry 0x")
  );
}

export function isFleetTrackerLogMarker(line: string): boolean {
  return (
    line.includes("ESP32-S3 4G LTE SIM Standalone Hardware Tracker") ||
    line.includes("[FIRMWARE] Running version") ||
    line.includes("[AuthStorage]") ||
    line.includes("[MODEM]") ||
    line.includes("[4G SIM]") ||
    line.includes("[4G NETWORK]") ||
    line.includes("[PPP]") ||
    line.includes("[GNSS") ||
    line.includes("[DEVICE IDENTITY]") ||
    line.includes("[4G HEARTBEAT]") ||
    line.includes("[4G TELEMETRY]") ||
    line.includes("[INGEST ") ||
    line.includes("[AUTH] ")
  );
}

export interface PassiveBootExtraction {
  firmware?: string;
  nvsConfigured?: boolean;
  deviceId?: string;
  chipSerial?: string;
  shouldTriggerFollowup?: boolean;
}

export function extractPassiveBootInfo(line: string): PassiveBootExtraction {
  const result: PassiveBootExtraction = {};

  const fwMatch = line.match(/\[FIRMWARE\]\s+Running version\s+v?([A-Za-z0-9._-]+)/);
  if (fwMatch) {
    result.firmware = fwMatch[1];
  }

  const authMatch = line.match(
    /\[AuthStorage\].*token_provisioned=(YES|NO),\s*cached_id=([A-Za-z0-9_-]+)/,
  );
  if (authMatch) {
    result.nvsConfigured = authMatch[1] === "YES";
    result.deviceId = authMatch[2];
  }

  const idMatch = line.match(/\[DEVICE IDENTITY\]\s+Active Device ID:\s*([A-Za-z0-9_-]+)/);
  if (idMatch) {
    result.deviceId = idMatch[1];
    const snMatch = line.match(/\bSN:\s*([A-Za-z0-9_-]+)/);
    if (snMatch) {
      result.chipSerial = snMatch[1];
    }
  }

  const hbMatch =
    line.match(/\[4G (?:HEARTBEAT|TELEMETRY)\]\s+Transmitting\s+([A-Za-z0-9_-]+)/) ||
    line.match(/\[INGEST CHECK-IN\]\s+Checking in hardware tracker '([A-Za-z0-9_-]+)'/);
  if (hbMatch) {
    result.deviceId = hbMatch[1];
  }

  if (line.includes("[INGEST RESPONSE]") || line.includes("[AUTH] Cloud upload paused")) {
    result.shouldTriggerFollowup = true;
  }

  return result;
}
