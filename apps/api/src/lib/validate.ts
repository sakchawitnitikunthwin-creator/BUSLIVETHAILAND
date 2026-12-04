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

export function assertDb(error: { message: string; code?: string } | null): void {
  if (!error) return;
  console.error("supabase error", error.code, error.message);
  throw new HttpError("UPSTREAM_ERROR", "database request failed");
}
