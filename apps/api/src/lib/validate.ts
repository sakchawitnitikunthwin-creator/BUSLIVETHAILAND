import type { ApiErrorCode } from "@blt/shared";
import type { z } from "zod";
import { HttpError } from "./errors";

export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
  what: string,
): z.infer<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues
    .map((issue) => `${issue.path.join(".") || what}: ${issue.message}`)
    .join("; ");
  throw new HttpError("BAD_REQUEST", `invalid ${what} (${detail})`);
}

/** Validates what came back from the database before it leaves the API. */
export function parseOutput<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  console.error("response schema mismatch", result.error.issues.slice(0, 5));
  throw new HttpError("INTERNAL", "unexpected data shape");
}

const codeByKey: Record<string, ApiErrorCode> = {
  unauthenticated: "UNAUTHENTICATED",
  forbidden: "FORBIDDEN",
  not_found: "NOT_FOUND",
  invalid_input: "BAD_REQUEST",
  invalid_role: "BAD_REQUEST",
  note_required: "BAD_REQUEST",
};

/**
 * Maps a database error to an HTTP error. Business rules raised by our own SQL functions
 * arrive as 'BLT:<key>' and keep their key; everything else is reduced to a generic
 * message so table names, constraints and SQL never reach the client.
 */
export function assertDb(error: { message: string; code?: string } | null): void {
  if (!error) return;
  const key = /^BLT:([a-z_]+)$/.exec(error.message)?.[1];
  if (key) throw new HttpError(codeByKey[key] ?? "CONFLICT", key.replaceAll("_", " "), key);
  if (error.code === "42501") throw new HttpError("FORBIDDEN", "not allowed", "forbidden");
  if (error.code === "23505") throw new HttpError("CONFLICT", "already exists", "duplicate");
  // A row that other records still point at (a stop in a route, a vehicle with trips).
  if (error.code === "23503") throw new HttpError("CONFLICT", "still in use", "in_use");
  if (error.code === "23514" || error.code === "22P02") {
    throw new HttpError("BAD_REQUEST", "invalid value", "invalid_input");
  }
  console.error("supabase error", error.code, error.message);
  throw new HttpError("UPSTREAM_ERROR", "database request failed");
}

export async function readJson(request: { json(): Promise<unknown> }): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError("BAD_REQUEST", "request body must be JSON");
  }
}
