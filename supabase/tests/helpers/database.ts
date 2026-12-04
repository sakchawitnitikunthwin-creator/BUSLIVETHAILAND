import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
export const supabaseDir = join(here, "..", "..");

/** Superuser connection to the server's maintenance database (never a real Supabase URL). */
export const adminUrl =
  process.env.TEST_PG_ADMIN_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
export const testDbName = process.env.TEST_PG_DATABASE ?? "blt_test";

export function testDbUrl(): string {
  const url = new URL(adminUrl);
  url.pathname = `/${testDbName}`;
  return url.toString();
}

export function migrationFiles(): string[] {
  const dir = join(supabaseDir, "migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => join(dir, f));
}

/**
 * Drop and recreate the test database, then apply: Supabase shim -> every migration in
 * order -> seed.sql. Throws on the first SQL error, so a broken migration fails the run.
 */
export async function rebuildTestDatabase(): Promise<{ migrations: number }> {
  if (!/^[a-z_][a-z0-9_]*$/.test(testDbName)) throw new Error("unsafe test database name");
  const host = new URL(adminUrl).hostname;
  if (!["127.0.0.1", "localhost", "::1", "postgres"].includes(host)) {
    throw new Error(`refusing to rebuild a database on non-local host "${host}"`);
  }

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query(`drop database if exists ${testDbName} with (force)`);
    await admin.query(`create database ${testDbName}`);
  } finally {
    await admin.end();
  }

  const db = new pg.Client({ connectionString: testDbUrl() });
  await db.connect();
  try {
    const apply = async (file: string) => {
      try {
        await db.query(readFileSync(file, "utf8"));
      } catch (error) {
        throw new Error(`failed applying ${file}: ${(error as Error).message}`, { cause: error });
      }
    };
    await apply(join(here, "supabase-shim.sql"));
    const files = migrationFiles();
    for (const file of files) await apply(file);
    await apply(join(supabaseDir, "seed.sql"));
    // Seed must be idempotent.
    await apply(join(supabaseDir, "seed.sql"));
    return { migrations: files.length };
  } finally {
    await db.end();
  }
}
