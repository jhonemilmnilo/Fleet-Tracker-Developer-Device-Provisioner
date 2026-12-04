import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { getRequestContext } from "@/lib/auth/server";

const DUMMY_PASSWORD_HASH = bcrypt.hashSync("fleet-pulse-invalid-password", 12);

export async function POST(req: NextRequest) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = (await req.json()) as { email?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON request body." }, { status: 400 });
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      { ok: false, error: "Email and password are required." },
      { status: 400 },
    );
  }

  try {
    const pool = getPool();
    const userRes = await pool.query<{
      id: string;
      email: string;
      password_hash: string;
      role: string;
      is_active: boolean;
    }>(
      `
        SELECT id, email, password_hash, role, is_active
        FROM users
        WHERE LOWER(email) = LOWER($1)
        LIMIT 1
      `,
      [email],
    );

    const user = userRes.rows[0];
    const passwordMatches = await bcrypt.compare(
      password,
      user?.password_hash ?? DUMMY_PASSWORD_HASH,
    );

    if (!user || !user.is_active || !passwordMatches) {
      return NextResponse.json(
        { ok: false, error: "Email or password is incorrect." },
        { status: 401 },
      );
    }

    if (user.role !== "Admin") {
      return NextResponse.json(
        { ok: false, error: "Admin role is required to sign in." },
        { status: 403 },
      );
    }

    const { ipAddress, userAgent } = getRequestContext(req);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const sessionRes = await client.query<{ id: string }>(
        `
          INSERT INTO user_sessions (user_id, last_activity_at, expires_at, ip_address, user_agent)
          VALUES ($1, NOW(), NOW() + INTERVAL '24 hours', $2, $3)
          RETURNING id
        `,
        [user.id, ipAddress, userAgent],
      );

      await client.query(`UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, [
        user.id,
      ]);

      await client.query("COMMIT");

      const token = sessionRes.rows[0].id;
      return NextResponse.json({ ok: true, token });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authentication failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
