import {
  InvitationResponseRequest,
  MeResponse,
  OkResponse,
  UpdateProfileRequest,
  Uuid,
} from "@blt/shared";
import { Hono } from "hono";
import type { AppEnv } from "../lib/context";
import { requireUser } from "../lib/middleware";
import { assertDb, parseInput, parseOutput, readJson } from "../lib/validate";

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

meRoutes.patch("/me", requireUser, async (c) => {
  const input = parseInput(UpdateProfileRequest, await readJson(c.req), "profile");
  const { error } = await c
    .get("userDb")
    .from("profiles")
    .update({ display_name: input.display_name })
    .eq("id", c.get("userId"));
  assertDb(error);
  return c.json(parseOutput(OkResponse, { ok: true }));
});

/** Accept or decline an invitation addressed to the caller. Consent is theirs alone. */
meRoutes.post("/me/invitations/:operatorId/respond", requireUser, async (c) => {
  const operatorId = parseInput(Uuid, c.req.param("operatorId"), "operator id");
  const input = parseInput(InvitationResponseRequest, await readJson(c.req), "response");
  const { error } = await c
    .get("userDb")
    .rpc("respond_to_invitation", { p_operator_id: operatorId, p_accept: input.accept });
  assertDb(error);
  return c.json(parseOutput(OkResponse, { ok: true }));
});
