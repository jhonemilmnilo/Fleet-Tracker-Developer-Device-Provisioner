import type { LoginResponse } from "@/types/auth";
import type { DeviceListResponse, IssueTokenResponse } from "@/types/device";

const HTTP_TIMEOUT_MS = 15_000;
const ADMIN_API_ROUTE = "/api/admin";

export class UnauthorizedError extends Error {
  constructor(message = "Session expired") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = HTTP_TIMEOUT_MS,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function postAdminApi<T extends { ok?: boolean; error?: string }>(
  body: Record<string, unknown>,
  jwt?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (jwt) {
    headers.Authorization = `Bearer ${jwt}`;
  }

  const res = await fetchWithTimeout(ADMIN_API_ROUTE, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as T;

  if (res.status === 401) {
    throw new UnauthorizedError(data.error || "Session expired");
  }

  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }

  return data;
}

export async function loginAdmin(email: string, password: string): Promise<LoginResponse> {
  const data = await postAdminApi<LoginResponse>({ action: "login", email, password });
  if (!data.token) {
    throw new Error(data.error || "Login failed: missing session token.");
  }
  return data;
}

export async function listDevices(jwt: string): Promise<DeviceListResponse> {
  return postAdminApi<DeviceListResponse>({ action: "list" }, jwt);
}

export async function issueDeviceToken(
  jwt: string,
  deviceId: string,
  label: string,
): Promise<IssueTokenResponse> {
  return postAdminApi<IssueTokenResponse>({ action: "issue", deviceId, label }, jwt);
}

export async function revokeDeviceCredential(jwt: string, id: string): Promise<{ ok?: boolean }> {
  return postAdminApi<{ ok?: boolean }>({ action: "revoke", id }, jwt);
}
