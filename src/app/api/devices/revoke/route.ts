import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import {
  getRequestContext,
  recordCredentialAudit,
  requireAdmin,
} from "@/lib/auth/server";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin(req);
    if ("response" in auth) return auth.response;

    let body: { id?: unknown };
    try {
      body = (await req.json()) as { id?: unknown };
    } catch {
      return NextResponse.json({ ok: false, error: "Invalid JSON request body." }, { status: 400 });
    }

    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ ok: false, error: "Valid credential id is required." }, { status: 400 });
    }

    const { ipAddress, userAgent } = getRequestContext(req);
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const prevCred = await client.query<{ id: string; vehicle_id: string; is_active: boolean }>(
        `SELECT id, vehicle_id, is_active FROM device_credentials WHERE id = $1 LIMIT 1`,
        [id],
      );

      if (prevCred.rowCount === 0) {
        await client.query("ROLLBACK");
        return NextResponse.json({ ok: false, error: "Credential not found." }, { status: 404 });
      }

      const updateRes = await client.query<{ id: string; vehicle_id: string; is_active: boolean }>(
        `
          UPDATE device_credentials
          SET is_active = FALSE, updated_at = NOW()
          WHERE id = $1
          RETURNING id, vehicle_id, is_active
        `,
        [id],
      );

      const updatedCred = updateRes.rows[0];

      await recordCredentialAudit(client, {
        actorUserId: auth.admin.userId,
        action: "DEVICE_TOKEN_REVOKED",
        credentialId: updatedCred.id,
        description: `Revoked device credential for vehicle ${updatedCred.vehicle_id}`,
        beforeData: prevCred.rows[0],
        afterData: updatedCred,
        ipAddress,
        userAgent,
      });

      await client.query("COMMIT");

      return NextResponse.json({ ok: true });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to revoke credential.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
