import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/server";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdmin(req);
    if ("response" in auth) return auth.response;

    const pool = getPool();

    const [credRes, vehicleRes] = await Promise.all([
      pool.query(
        `
          SELECT
            dc.id,
            v.device_id,
            v.device_name AS label,
            dc.is_active,
            dc.last_seen_at,
            dc.created_at
          FROM device_credentials dc
          INNER JOIN vehicles v ON v.id = dc.vehicle_id
          ORDER BY dc.created_at DESC
        `,
      ),
      pool.query(
        `
          SELECT device_id, online, battery, status
          FROM vehicles
          ORDER BY updated_at DESC, device_id ASC
        `,
      ),
    ]);

    return NextResponse.json({
      ok: true,
      credentials: credRes.rows,
      vehicles: vehicleRes.rows,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load devices.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
