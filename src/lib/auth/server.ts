import type { PoolClient } from "pg";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AdminContext {
  userId: string;
  sessionId: string;
  email: string;
}

export function getRequestContext(req: NextRequest): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  const ipAddress = forwarded || realIp || null;
  const userAgent = req.headers.get("user-agent") || null;
  return { ipAddress, userAgent };
}

export async function requireAdmin(
  req: NextRequest,
): Promise<{ admin: AdminContext } | { response: NextResponse }> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const sessionId = match?.[1]?.trim() || "";

  if (!sessionId) {
    return {
      response: NextResponse.json(
        { ok: false, error: "Authentication required." },
        { status: 401 },
      ),
    };
  }

  if (!UUID_REGEX.test(sessionId)) {
    return {
      response: NextResponse.json(
        { ok: false, error: "Invalid session token." },
        { status: 401 },
      ),
    };
  }

  const pool = getPool();
  const res = await pool.query<{
    user_id: string;
    session_id: string;
    email: string;
    role: string;
    is_active: boolean;
  }>(
    `
      SELECT
        u.id AS user_id,
        s.id AS session_id,
        u.email,
        u.role,
        u.is_active
      FROM user_sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.id = $1
        AND s.revoked_at IS NULL
        AND s.expires_at > NOW()
      LIMIT 1
    `,
    [sessionId],
  );

  const row = res.rows[0];
  if (!row || !row.is_active) {
    return {
      response: NextResponse.json(
        { ok: false, error: "Session expired or inactive." },
        { status: 401 },
      ),
    };
  }

  if (row.role !== "Admin") {
    return {
      response: NextResponse.json(
        { ok: false, error: "Admin role is required for device provisioning." },
        { status: 403 },
      ),
    };
  }

  await pool.query(`UPDATE user_sessions SET last_activity_at = NOW() WHERE id = $1`, [
    row.session_id,
  ]);

  return {
    admin: {
      userId: row.user_id,
      sessionId: row.session_id,
      email: row.email,
    },
  };
}

export async function recordCredentialAudit(
  client: PoolClient,
  params: {
    actorUserId: string;
    action: "DEVICE_TOKEN_ISSUED" | "DEVICE_TOKEN_REVOKED";
    credentialId: string;
    description: string;
    beforeData: Record<string, unknown> | null;
    afterData: Record<string, unknown>;
    ipAddress: string | null;
    userAgent: string | null;
  },
): Promise<void> {
  await client.query(
    `
      INSERT INTO audit_logs (
        actor_user_id, action, entity_type, entity_id, description,
        before_data, after_data, ip_address, user_agent
      )
      VALUES ($1, $2, 'device_credential', $3, $4, $5::jsonb, $6::jsonb, $7::inet, $8)
    `,
    [
      params.actorUserId,
      params.action,
      params.credentialId,
      params.description,
      params.beforeData ? JSON.stringify(params.beforeData) : null,
      JSON.stringify(params.afterData),
      params.ipAddress,
      params.userAgent,
    ],
  );
}
