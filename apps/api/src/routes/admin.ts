import {
  AdminOperatorListResponse,
  AdminOperatorQuery,
  AdminRouteApplicationListResponse,
  AdminRouteApplicationQuery,
  AuditLogResponse,
  OperatorDecisionRequest,
  OperatorDecisionResponse,
  RouteApplicationDecisionRequest,
  RouteApplicationDecisionResponse,
  Uuid,
} from "@blt/shared";
import { Hono } from "hono";
import type { AppEnv } from "../lib/context";
import { requirePlatformAdmin, requireUser } from "../lib/middleware";
import { assertDb, parseInput, parseOutput, readJson } from "../lib/validate";

/**
 * Platform admin API. `requirePlatformAdmin` gives a clean 403, but authority comes from
 * the database: lists are filtered by RLS and decisions go through SQL functions that
 * re-check `platform_admins` for the calling user and write the audit log.
 */
export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("/admin/*", requireUser, requirePlatformAdmin);

adminRoutes.get("/admin/operators", async (c) => {
  const query = parseInput(AdminOperatorQuery, c.req.query(), "query");
  let request = c
    .get("userDb")
    .from("operators")
    .select(
      "id, slug, display_name, description, website_url, public_contact_phone, status, public_tracking_enabled, is_demo, created_at, status_changed_at, private:operator_private_details(legal_name, business_registration_number, contact_name, contact_email, contact_phone, address, review_note)",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (query.status) request = request.eq("status", query.status);
  const { data, error } = await request;
  assertDb(error);
  return c.json(parseOutput(AdminOperatorListResponse, { operators: data ?? [] }));
});

adminRoutes.post("/admin/operators/:operatorId/decision", async (c) => {
  const operatorId = parseInput(Uuid, c.req.param("operatorId"), "operator id");
  const input = parseInput(OperatorDecisionRequest, await readJson(c.req), "decision");
  const { data, error } = await c.get("userDb").rpc("decide_operator", {
    p_operator_id: operatorId,
    p_decision: input.decision,
    p_note: input.note,
  });
  assertDb(error);
  return c.json(parseOutput(OperatorDecisionResponse, { status: data }));
});

adminRoutes.get("/admin/route-applications", async (c) => {
  const query = parseInput(AdminRouteApplicationQuery, c.req.query(), "query");
  let request = c
    .get("userDb")
    .from("route_applications")
    .select(
      "id, operator_id, status, route_code, route_name, transport_mode, province_codes, proposal, evidence_notes, review_note, submitted_at, reviewed_at, resulting_route_id, created_at, updated_at, operator:operators!inner(id, display_name, status)",
    )
    // Drafts are the operator's private workspace until they submit.
    .neq("status", "DRAFT")
    .order("submitted_at", { ascending: false })
    .limit(200);
  if (query.status) request = request.eq("status", query.status);
  const { data, error } = await request;
  assertDb(error);
  return c.json(parseOutput(AdminRouteApplicationListResponse, { applications: data ?? [] }));
});

adminRoutes.post("/admin/route-applications/:applicationId/decision", async (c) => {
  const applicationId = parseInput(Uuid, c.req.param("applicationId"), "application id");
  const input = parseInput(RouteApplicationDecisionRequest, await readJson(c.req), "decision");
  const { data, error } = await c.get("userDb").rpc("decide_route_application", {
    p_application_id: applicationId,
    p_decision: input.decision,
    p_note: input.note,
  });
  assertDb(error);
  return c.json(parseOutput(RouteApplicationDecisionResponse, { route_id: data ?? null }));
});

adminRoutes.get("/admin/audit-logs", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("audit_logs")
    .select("id, actor_user_id, operator_id, action, entity_type, entity_id, metadata, created_at")
    .order("id", { ascending: false })
    .limit(100);
  assertDb(error);
  return c.json(parseOutput(AuditLogResponse, { entries: data ?? [] }));
});
