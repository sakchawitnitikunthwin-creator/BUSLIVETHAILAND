import pg from "pg";
import { testDbUrl } from "./database";

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: testDbUrl(), max: 2 });
  return pool;
}

export async function closePool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}

export interface Session {
  /** Act as a signed-in user, exactly like PostgREST does: role + JWT claims. */
  asUser(userId: string): Promise<void>;
  /** Act as an anonymous passenger. */
  asAnon(): Promise<void>;
  /** Act as the server-side service role (bypasses RLS). */
  asServiceRole(): Promise<void>;
  /** Back to the superuser that owns the schema — for arranging fixtures only. */
  asSuperuser(): Promise<void>;
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<R>>;
  /** Runs a statement that MUST fail; returns its SQLSTATE. The transaction stays usable. */
  expectError(sql: string, params?: unknown[]): Promise<string>;
  /** Like expectError, but returns the error message (for 'BLT:<key>' business errors). */
  expectMessage(sql: string, params?: unknown[]): Promise<string>;
}

/**
 * Runs `fn` in a transaction that is always rolled back, so tests never leak state
 * into each other.
 */
export async function withSession<T>(fn: (s: Session) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  const setIdentity = async (role: string | null, claims: Record<string, unknown>) => {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(claims),
    ]);
    if (role) await client.query(`set local role ${role}`);
  };
  const expectFailure = async (sql: string, params?: unknown[]) => {
    await client.query("savepoint expect_error");
    try {
      await client.query(sql, params);
    } catch (error) {
      await client.query("rollback to savepoint expect_error");
      return error as { code?: string; message?: string };
    }
    await client.query("rollback to savepoint expect_error");
    throw new Error(`expected statement to fail but it succeeded: ${sql}`);
  };
  const session: Session = {
    asUser: (userId) => setIdentity("authenticated", { sub: userId, role: "authenticated" }),
    asAnon: () => setIdentity("anon", { role: "anon" }),
    asServiceRole: () => setIdentity("service_role", { role: "service_role" }),
    asSuperuser: () => setIdentity(null, {}),
    query: (sql, params) => client.query(sql, params),
    expectError: (sql, params) => expectFailure(sql, params).then((e) => e.code ?? "unknown"),
    expectMessage: (sql, params) => expectFailure(sql, params).then((e) => e.message ?? ""),
  };
  try {
    await client.query("begin");
    return await fn(session);
  } finally {
    await client.query("rollback").catch(() => undefined);
    client.release();
  }
}

/** SQLSTATE for both "permission denied" and "new row violates row-level security policy". */
export const DENIED = "42501";
export const FK_VIOLATION = "23503";
