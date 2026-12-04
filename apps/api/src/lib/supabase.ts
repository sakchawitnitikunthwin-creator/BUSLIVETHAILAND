import type { ApiEnv } from "@blt/shared";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Creates a stateless Supabase client. With `accessToken` the request runs as that user
 * (role `authenticated`), otherwise as `anon`. Either way Row Level Security decides what
 * is visible — the Worker holds no service-role key in Phase 1.
 */
export function createSupabase(
  env: ApiEnv,
  options: { accessToken?: string; fetch?: typeof fetch } = {},
): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      ...(options.fetch ? { fetch: options.fetch } : {}),
      headers: options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {},
    },
  });
}
