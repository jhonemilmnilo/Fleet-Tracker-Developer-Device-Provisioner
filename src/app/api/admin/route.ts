import { NextRequest, NextResponse } from "next/server";

const HTTP_TIMEOUT_MS = 15_000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function extractUserIdFromJwt(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as Record<
      string,
      unknown
    >;
    const candidate =
      payload.sub ?? payload.user_id ?? payload.userId ?? payload.actor_user_id ?? payload.id;
    if (typeof candidate === "string" && UUID_REGEX.test(candidate)) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

async function enrichLatestAuditLog(params: {
  supabaseUrl: string;
  serviceKey: string;
  auditAction: "DEVICE_TOKEN_ISSUED" | "DEVICE_TOKEN_REVOKED";
  actorUserId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<void> {
  const { supabaseUrl, serviceKey, auditAction, actorUserId, ipAddress, userAgent } = params;
  if (!serviceKey || (!actorUserId && !ipAddress && !userAgent)) return;

  const headers: Record<string, string> = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  try {
    const findRes = await fetch(
      `${supabaseUrl}/rest/v1/audit_logs?select=id&action=eq.${auditAction}&actor_user_id=is.null&order=id.desc&limit=1`,
      { headers, cache: "no-store" },
    );
    if (!findRes.ok) return;

    const rows = (await findRes.json().catch(() => [])) as Array<{ id?: number }>;
    const rowId = rows[0]?.id;
    if (!rowId) return;

    await fetch(`${supabaseUrl}/rest/v1/audit_logs?id=eq.${rowId}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        ...(actorUserId ? { actor_user_id: actorUserId } : {}),
        ...(ipAddress ? { ip_address: ipAddress } : {}),
        ...(userAgent ? { user_agent: userAgent } : {}),
      }),
      cache: "no-store",
    });
  } catch {
    // Non-blocking: never fail the primary issue/revoke operation if audit enrichment fails
  }
}

export async function POST(req: NextRequest) {
  const supabaseUrl = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY ?? "";
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes("YOUR_PROJECT_REF")) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables. Configure .env.local or Vercel Project Settings.",
      },
      { status: 500 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON request body." }, { status: 400 });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: supabaseAnonKey,
  };

  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HTTP_TIMEOUT_MS);

  try {
    const upstream = await fetch(`${supabaseUrl}/functions/v1/admin-credentials`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });

    const data = (await upstream.json().catch(() => ({}))) as Record<string, unknown>;

    if (upstream.ok && data?.ok !== false) {
      const action = body?.action;
      if (action === "issue" || action === "revoke") {
        const actorUserId = extractUserIdFromJwt(authHeader);
        const ipAddress =
          req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          req.headers.get("x-real-ip") ||
          null;
        const userAgent = req.headers.get("user-agent") || null;

        await enrichLatestAuditLog({
          supabaseUrl,
          serviceKey: supabaseServiceKey,
          auditAction: action === "issue" ? "DEVICE_TOKEN_ISSUED" : "DEVICE_TOKEN_REVOKED",
          actorUserId,
          ipAddress,
          userAgent,
        });
      }
    }

    return NextResponse.json(data, { status: upstream.status });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return NextResponse.json(
        { ok: false, error: `Admin API timed out after ${Math.round(HTTP_TIMEOUT_MS / 1000)}s.` },
        { status: 504 },
      );
    }
    const message = err instanceof Error ? err.message : "Failed to reach Supabase admin function.";
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
