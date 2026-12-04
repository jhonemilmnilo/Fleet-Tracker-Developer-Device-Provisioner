export type UsbConnectionStatus =
  | "disconnected"
  | "probing"
  | "connected"
  | "no_firmware";

export interface UsbDeviceInfo {
  deviceId: string | null;
  firmware: string | null;
  nvsAuthLabel: string | null;
  nvsConfigured: boolean | null;
  chipSerial: string | null;
}
