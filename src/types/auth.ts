export type ToastVariant = "ok" | "err" | "warn";

export interface FlashToast {
  msg: string;
  type: ToastVariant;
}

export interface AdminSession {
  jwt: string;
  adminEmail: string;
}

export interface LoginResponse {
  ok?: boolean;
  token?: string;
  adminEmail?: string;
  displayName?: string;
  error?: string;
}
