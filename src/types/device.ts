export type DeviceFilter = "active" | "revoked" | "all";

export interface DeviceCredential {
  id: string;
  device_id: string;
  label: string | null;
  is_active: boolean;
  last_seen_at: string | null;
  created_at?: string;
}

export interface VehicleSummary {
  device_id?: string;
  deviceId?: string;
  online?: boolean;
  battery?: number | null;
  status?: string | null;
}

export interface DeviceListResponse {
  ok?: boolean;
  credentials: DeviceCredential[];
  vehicles: VehicleSummary[];
  error?: string;
}

export interface IssueTokenResponse {
  ok?: boolean;
  token: string;
  error?: string;
}
