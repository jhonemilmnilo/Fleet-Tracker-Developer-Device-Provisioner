import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import {
  getRequestContext,
  recordCredentialAudit,
  requireAdmin,
} from "@/lib/auth/server";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin(req);
    if ("response" in auth) return auth.response;

    let body: { deviceId?: unknown; label?: unknown };
    try {
      body = (await req.json()) as { deviceId?: unknown; label?: unknown };
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid JSON request body." }, { status: 400 });
    }

    const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
    const label = typeof body.label === "string" ? body.label.trim() || null : null;

    if (!deviceId || deviceId.length > 100) {
      return NextResponse.json(
        { ok: false, error: "A valid deviceId (1-100 characters) is required." },
        { status: 400 },
      );
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const credentialHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const { ipAddress, userAgent } = getRequestContext(req);

    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const vehicleRes = await client.query<{ id: string }>(
        `
          INSERT INTO vehicles (device_id, device_name, status, online)
          VALUES ($1, $2, 'Offline', FALSE)
          ON CONFLICT (device_id) DO UPDATE SET
            device_name = COALESCE(EXCLUDED.device_name, vehicles.device_name),
            updated_at = NOW()
          RETURNING id
        `,
        [deviceId, label],
      );

      const vehicleId = vehicleRes.rows[0].id;

      const prevCred = await client.query<{ id: string; vehicle_id: string; is_active: boolean }>(
        `SELECT id, vehicle_id, is_active FROM device_credentials WHERE vehicle_id = $1 LIMIT 1`,
        [vehicleId],
      );

      const credRes = await client.query<{ id: string; vehicle_id: string; is_active: boolean }>(
        `
          INSERT INTO device_credentials (vehicle_id, credential_hash, is_active)
          VALUES ($1, $2, TRUE)
          ON CONFLICT (vehicle_id) DO UPDATE SET
            credential_hash = EXCLUDED.credential_hash,
            is_active = TRUE,
            updated_at = NOW()
          RETURNING id, vehicle_id, is_active
        `,
        [vehicleId, credentialHash],
      );

      const savedCred = credRes.rows[0];

      await recordCredentialAudit(client, {
        actorUserId: auth.admin.userId,
        action: "DEVICE_TOKEN_ISSUED",
        credentialId: savedCred.id,
        description: `Issued device credential for vehicle ${vehicleId}`,
        beforeData: prevCred.rows[0] ?? null,
        afterData: savedCred,
        ipAddress,
        userAgent,
      });

      await client.query("COMMIT");

      return NextResponse.json({ ok: true, token: rawToken });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to issue device token.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
