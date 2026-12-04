import type { ApiEnv } from "@blt/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface AppDeps {
  /** Override the fetch used to reach Supabase (tests). */
  fetch?: typeof fetch;
  /** Override the clock (tests). */
  now?: () => Date;
}

export type AppEnv = {
  Bindings: Record<string, unknown>;
  Variables: {
    env: ApiEnv;
    deps: AppDeps;
    /** Anonymous client: sees exactly what a passenger may see (RLS, role anon). */
    publicDb: SupabaseClient;
    /** Set by requireUser: client carrying the caller's JWT, so RLS applies as that user. */
    userDb: SupabaseClient;
    userId: string;
  };
};
