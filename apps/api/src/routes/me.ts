import { MeResponse } from "@blt/shared";
import { Hono } from "hono";
import type { AppEnv } from "../lib/context";
import { requireUser } from "../lib/middleware";
import { assertDb, parseOutput } from "../lib/validate";

export const meRoutes = new Hono<AppEnv>();

/**
 * Who am I, and which tenants do I belong to? Everything is read through the caller's own
 * JWT, so the answer comes from RLS-protected membership tables — a client cannot claim an
 * operator_id or the platform-admin role by sending it.
 */
meRoutes.get("/me", requireUser, async (c) => {
  const db = c.get("userDb");
  const userId = c.get("userId");
  const [profile, admin, memberships] = await Promise.all([
    db.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
    db.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
    db
      .from("operator_members")
      .select(
        "operator_id, role, status, operator:operators!inner(id, slug, display_name, status, is_demo)",
      )
      .eq("user_id", userId)
      .in("status", ["ACTIVE", "INVITED"]),
  ]);
  assertDb(profile.error);
  assertDb(admin.error);
  assertDb(memberships.error);
  return c.json(
    parseOutput(MeResponse, {
      user: { id: userId, display_name: profile.data?.display_name ?? null },
      is_platform_admin: Boolean(admin.data),
      memberships: memberships.data ?? [],
    }),
  );
});
