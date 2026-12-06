import {
  InviteMemberRequest,
  OkResponse,
  OperatorDetailResponse,
  OperatorMembersResponse,
  OperatorRoutesResponse,
  RegisterOperatorRequest,
  RegisterOperatorResponse,
  RouteApplicationInput,
  RouteApplicationListResponse,
  RouteApplicationResponse,
  UpdateMemberRequest,
  UpdateOperatorRequest,
  Uuid,
} from "@blt/shared";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../lib/context";
import { HttpError, notFound } from "../lib/errors";
import { requireUser } from "../lib/middleware";
import { assertDb, parseInput, parseOutput, readJson } from "../lib/validate";

/**
 * Operator portal API. Every query runs with the caller's JWT: the `:operatorId` in the
 * URL only *selects* a tenant, it never grants access — RLS and the SQL workflow functions
 * check the caller's real membership. A tenant the caller cannot see is a 404.
 */
export const operatorRoutes = new Hono<AppEnv>();
operatorRoutes.use("/operator/*", requireUser);
operatorRoutes.use("/operators/*", requireUser);

const ok = (c: Context<AppEnv>) => c.json(parseOutput(OkResponse, { ok: true }));
const operatorId = (c: Context<AppEnv>) =>
  parseInput(Uuid, c.req.param("operatorId"), "operator id");

const OPERATOR_COLUMNS =
  "id, slug, display_name, description, website_url, public_contact_phone, status, public_tracking_enabled, is_demo, created_at, status_changed_at";
const PRIVATE_COLUMNS =
  "legal_name, business_registration_number, contact_name, contact_email, contact_phone, address, review_note";
const APPLICATION_COLUMNS =
  "id, operator_id, status, route_code, route_name, transport_mode, province_codes, proposal, evidence_notes, review_note, submitted_at, reviewed_at, resulting_route_id, created_at, updated_at";

// ------------------------------------------------------------------ registration
operatorRoutes.post("/operator/applications", async (c) => {
  const input = parseInput(RegisterOperatorRequest, await readJson(c.req), "application");
  const { data, error } = await c.get("userDb").rpc("register_operator", {
    p_display_name: input.display_name,
    p_legal_name: input.legal_name,
    p_business_registration_number: input.business_registration_number,
    p_contact_name: input.contact_name,
    p_contact_email: input.contact_email,
    p_contact_phone: input.contact_phone,
    p_address: input.address,
    p_description: input.description,
  });
  assertDb(error);
  return c.json(parseOutput(RegisterOperatorResponse, { operator_id: data }), 201);
});

// ------------------------------------------------------------------ profile
operatorRoutes.get("/operators/:operatorId", async (c) => {
  const id = operatorId(c);
  const db = c.get("userDb");
  const [operator, membership, details] = await Promise.all([
    db.from("operators").select(OPERATOR_COLUMNS).eq("id", id).maybeSingle(),
    db
      .from("operator_members")
      .select("role")
      .eq("operator_id", id)
      .eq("user_id", c.get("userId"))
      .eq("status", "ACTIVE")
      .maybeSingle(),
    db.from("operator_private_details").select(PRIVATE_COLUMNS).eq("operator_id", id).maybeSingle(),
  ]);
  assertDb(operator.error);
  assertDb(membership.error);
  assertDb(details.error);
  // Public visibility of an approved operator is not membership: the portal is members-only.
  if (!operator.data || !membership.data) throw notFound("operator");
  return c.json(
    parseOutput(OperatorDetailResponse, {
      operator: operator.data,
      private: details.data ?? null,
      my_role: membership.data.role,
    }),
  );
});

operatorRoutes.patch("/operators/:operatorId", async (c) => {
  const id = operatorId(c);
  const input = parseInput(UpdateOperatorRequest, await readJson(c.req), "operator");
  const db = c.get("userDb");
  const pick = <K extends keyof typeof input>(keys: K[]) =>
    Object.fromEntries(keys.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
  const publicFields = pick(["display_name", "description", "website_url", "public_contact_phone"]);
  const privateFields = pick([
    "legal_name",
    "business_registration_number",
    "contact_name",
    "contact_email",
    "contact_phone",
    "address",
  ]);
  if (Object.keys(publicFields).length + Object.keys(privateFields).length === 0) {
    throw new HttpError("BAD_REQUEST", "nothing to change");
  }
  // RLS limits both updates to the operator's OWNER/ADMIN; zero rows means "not yours".
  if (Object.keys(publicFields).length > 0) {
    const { data, error } = await db
      .from("operators")
      .update(publicFields)
      .eq("id", id)
      .select("id");
    assertDb(error);
    if (!data?.length) throw new HttpError("FORBIDDEN", "not allowed", "forbidden");
  }
  if (Object.keys(privateFields).length > 0) {
    const { data, error } = await db
      .from("operator_private_details")
      .update(privateFields)
      .eq("operator_id", id)
      .select("operator_id");
    assertDb(error);
    if (!data?.length) throw new HttpError("FORBIDDEN", "not allowed", "forbidden");
  }
  return ok(c);
});

operatorRoutes.post("/operators/:operatorId/resubmit", async (c) => {
  const { error } = await c
    .get("userDb")
    .rpc("resubmit_operator", { p_operator_id: operatorId(c) });
  assertDb(error);
  return ok(c);
});

// ------------------------------------------------------------------ members
operatorRoutes.get("/operators/:operatorId/members", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .rpc("list_operator_members", { p_operator_id: operatorId(c) });
  assertDb(error);
  return c.json(parseOutput(OperatorMembersResponse, { members: data ?? [] }));
});

operatorRoutes.post("/operators/:operatorId/members", async (c) => {
  const id = operatorId(c);
  const input = parseInput(InviteMemberRequest, await readJson(c.req), "invitation");
  const { error } = await c.get("userDb").rpc("invite_operator_member", {
    p_operator_id: id,
    p_email: input.email,
    p_role: input.role,
  });
  assertDb(error);
  return c.json(parseOutput(OkResponse, { ok: true }), 201);
});

operatorRoutes.patch("/operators/:operatorId/members/:memberId", async (c) => {
  const id = operatorId(c);
  const memberId = parseInput(Uuid, c.req.param("memberId"), "member id");
  const input = parseInput(UpdateMemberRequest, await readJson(c.req), "member");
  const { data, error } = await c
    .get("userDb")
    .from("operator_members")
    .update(input)
    .eq("id", memberId)
    .eq("operator_id", id)
    .select("id");
  assertDb(error);
  if (!data?.length) throw notFound("member");
  return ok(c);
});

operatorRoutes.delete("/operators/:operatorId/members/:memberId", async (c) => {
  const id = operatorId(c);
  const memberId = parseInput(Uuid, c.req.param("memberId"), "member id");
  const { data, error } = await c
    .get("userDb")
    .from("operator_members")
    .delete()
    .eq("id", memberId)
    .eq("operator_id", id)
    .select("id");
  assertDb(error);
  if (!data?.length) throw notFound("member");
  return ok(c);
});

// ------------------------------------------------------------------ routes (read-only here)
operatorRoutes.get("/operators/:operatorId/routes", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("routes")
    .select(
      "id, code, name, origin_name, destination_name, transport_mode, status, is_demo, publish_requested_at, publication_note",
    )
    .eq("operator_id", operatorId(c))
    .order("code");
  assertDb(error);
  return c.json(parseOutput(OperatorRoutesResponse, { routes: data ?? [] }));
});

// ------------------------------------------------------------------ route applications
operatorRoutes.get("/operators/:operatorId/route-applications", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("route_applications")
    .select(APPLICATION_COLUMNS)
    .eq("operator_id", operatorId(c))
    .order("updated_at", { ascending: false })
    .limit(100);
  assertDb(error);
  return c.json(parseOutput(RouteApplicationListResponse, { applications: data ?? [] }));
});

operatorRoutes.post("/operators/:operatorId/route-applications", async (c) => {
  const id = operatorId(c);
  const input = parseInput(RouteApplicationInput, await readJson(c.req), "route application");
  const { data, error } = await c
    .get("userDb")
    .from("route_applications")
    // operator_id comes from the URL, but RLS only accepts it when the caller is an
    // OWNER/ADMIN of that (approved) operator.
    .insert({ ...input, operator_id: id, submitted_by: c.get("userId"), status: "DRAFT" })
    .select(APPLICATION_COLUMNS)
    .single();
  assertDb(error);
  return c.json(parseOutput(RouteApplicationResponse, { application: data }), 201);
});

const applicationId = (c: Context<AppEnv>) =>
  parseInput(Uuid, c.req.param("applicationId"), "application id");

operatorRoutes.patch("/operators/:operatorId/route-applications/:applicationId", async (c) => {
  const input = parseInput(RouteApplicationInput, await readJson(c.req), "route application");
  const { data, error } = await c
    .get("userDb")
    .from("route_applications")
    .update(input)
    .eq("id", applicationId(c))
    .eq("operator_id", operatorId(c))
    .select(APPLICATION_COLUMNS);
  assertDb(error);
  // RLS only exposes DRAFT / NEEDS_CHANGES rows for update.
  if (!data?.[0]) throw new HttpError("CONFLICT", "not editable", "not_editable");
  return c.json(parseOutput(RouteApplicationResponse, { application: data[0] }));
});

operatorRoutes.post(
  "/operators/:operatorId/route-applications/:applicationId/submit",
  async (c) => {
    const { data, error } = await c
      .get("userDb")
      .from("route_applications")
      .update({ status: "SUBMITTED" })
      .eq("id", applicationId(c))
      .eq("operator_id", operatorId(c))
      .select(APPLICATION_COLUMNS);
    assertDb(error);
    if (!data?.[0]) throw new HttpError("CONFLICT", "not editable", "not_editable");
    return c.json(parseOutput(RouteApplicationResponse, { application: data[0] }));
  },
);

operatorRoutes.delete("/operators/:operatorId/route-applications/:applicationId", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("route_applications")
    .delete()
    .eq("id", applicationId(c))
    .eq("operator_id", operatorId(c))
    .select("id");
  assertDb(error);
  if (!data?.length) throw new HttpError("CONFLICT", "only drafts can be deleted", "not_editable");
  return ok(c);
});
