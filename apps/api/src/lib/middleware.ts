import { ApiEnvSchema, parseEnv, type ApiEnv } from "@blt/shared";
import { createMiddleware } from "hono/factory";
import type { AppDeps, AppEnv } from "./context";
import { HttpError } from "./errors";
import { createSupabase } from "./supabase";

// Validate bindings once per isolate, not once per request.
const envCache = new WeakMap<object, ApiEnv>();

export const withContext = (deps: AppDeps) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const raw = c.env ?? {};
    let env = envCache.get(raw);
    if (!env) {
      env = parseEnv("api", ApiEnvSchema, raw);
      envCache.set(raw, env);
    }
    c.set("env", env);
    c.set("deps", deps);
    c.set("publicDb", createSupabase(env, { fetch: deps.fetch }));
    await next();
  });

/** Requires a valid Supabase access token; verified with Supabase Auth, never trusted blindly. */
export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header("Authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match?.[1]) throw new HttpError("UNAUTHENTICATED", "missing bearer token");
  const accessToken = match[1];

  const env = c.get("env");
  const userDb = createSupabase(env, { accessToken, fetch: c.get("deps").fetch });
  const { data, error } = await userDb.auth.getUser(accessToken);
  if (error || !data.user) throw new HttpError("UNAUTHENTICATED", "invalid or expired token");

  c.set("userDb", userDb);
  c.set("userId", data.user.id);
  // Never let a shared cache store a personalised response.
  c.header("Cache-Control", "private, no-store");
  await next();
});

/**
 * Early, friendly 403 for the admin area. This is not the security boundary: every admin
 * query still runs with the caller's JWT, so RLS and the SQL functions decide.
 */
export const requirePlatformAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const { data, error } = await c
    .get("userDb")
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", c.get("userId"))
    .maybeSingle();
  if (error || !data) throw new HttpError("FORBIDDEN", "platform admin only", "forbidden");
  await next();
});
