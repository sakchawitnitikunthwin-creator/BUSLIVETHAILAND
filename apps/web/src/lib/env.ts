import { WebEnvSchema, type WebEnv } from "@blt/shared";

export type WebEnvResult = { ok: true; env: WebEnv } | { ok: false; missing: string[] };

let cached: WebEnvResult | undefined;

/**
 * Validates the public build-time variables. Each one must be referenced literally so the
 * bundler can inline it. Returns a result instead of throwing so pages can render a clear
 * configuration error state rather than a blank screen.
 */
export function getWebEnv(): WebEnvResult {
  if (cached) return cached;
  const parsed = WebEnvSchema.safeParse({
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL ?? "",
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  cached = parsed.success
    ? { ok: true, env: parsed.data }
    : { ok: false, missing: [...new Set(parsed.error.issues.map((i) => i.path.join(".")))] };
  return cached;
}
