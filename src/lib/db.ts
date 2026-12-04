import { Pool } from "pg";

declare global {
  var __fleetPgPool: Pool | undefined;
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error(
      "Missing DATABASE_URL environment variable. Configure .env.local or deployment settings.",
    );
  }

  if (!globalThis.__fleetPgPool) {
    globalThis.__fleetPgPool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      application_name: "fleet-tracker-provisioner",
    });

    globalThis.__fleetPgPool.on("error", (err) => {
      console.error("Unexpected PostgreSQL pool error:", err);
    });
  }

  return globalThis.__fleetPgPool;
}
