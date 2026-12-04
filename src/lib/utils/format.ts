export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

export const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;
