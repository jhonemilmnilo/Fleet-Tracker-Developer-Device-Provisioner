import { toast } from "sonner";
import type { AdminSession, FlashToast, ToastVariant } from "@/types/auth";

const SESSION_KEY = "fleet_admin_session_v1";
const FLASH_TOAST_KEY = "fleet_admin_flash_toast_v1";
const TOAST_DURATION_MS = 3000;

export function loadSavedSession(): Partial<AdminSession> {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Partial<AdminSession>) : {};
  } catch {
    return {};
  }
}

export function saveSession(jwt: string | null, email: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (jwt && email) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ jwt, adminEmail: email }));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearSavedSession(): void {
  saveSession(null, null);
}

export function showToast(msg: string, type: ToastVariant = "ok", duration = TOAST_DURATION_MS): void {
  if (!msg) return;
  if (type === "err") {
    toast.error(msg, { duration });
  } else if (type === "warn") {
    toast.warning(msg, { duration });
  } else {
    toast.success(msg, { duration });
  }
}

export function queueFlashToast(msg: string, type: ToastVariant = "ok"): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(FLASH_TOAST_KEY, JSON.stringify({ msg, type }));
  } catch {
    // Ignore storage errors
  }
}

export function consumeFlashToast(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(FLASH_TOAST_KEY);
    if (!raw) return;
    sessionStorage.removeItem(FLASH_TOAST_KEY);
    const parsed = JSON.parse(raw) as Partial<FlashToast>;
    if (parsed?.msg) {
      showToast(parsed.msg, parsed.type || "ok");
    }
  } catch {
    // Ignore storage errors
  }
}
