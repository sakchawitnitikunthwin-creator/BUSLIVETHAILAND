import {
  AdminOperatorListResponse,
  AdminOperatorQuery,
  AdminRouteApplicationListResponse,
  AdminRouteApplicationQuery,
  AdminRouteQuery,
  AdminRoutesResponse,
  AuditLogResponse,
  OperatorDecisionRequest,
  OperatorDecisionResponse,
  RouteApplicationDecisionRequest,
  RouteApplicationDecisionResponse,
  RoutePublicationDecisionRequest,
  RoutePublicationDecisionResponse,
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

// ------------------------------------------------------------------ route publication
adminRoutes.get("/admin/routes", async (c) => {
  const { view } = parseInput(AdminRouteQuery, c.req.query(), "query");
  const db = c.get("userDb");
  let request = db
    .from("routes")
    .select(
      "id, operator_id, code, name, origin_name, destination_name, transport_mode, province_codes, status, is_demo, published_at, publish_requested_at, publication_note, operator:operators!inner(id, display_name, status)",
    )
    .limit(200);
  request =
    view === "REQUESTED"
      ? request
          .eq("status", "DRAFT")
          .not("publish_requested_at", "is", null)
          .order("publish_requested_at")
      : request.eq("status", view).order("updated_at", { ascending: false });
  const routes = await request;
  assertDb(routes.error);
  const routeIds = (routes.data ?? []).map((r) => r.id as string);
  if (routeIds.length === 0) return c.json(parseOutput(AdminRoutesResponse, { routes: [] }));

  // The reviewer sees exactly what would go public: every direction with its ordered stops.
  const directions = await db
    .from("route_directions")
    .select("id, route_id, name, direction_type, sort_order")
    .in("route_id", routeIds)
    .order("sort_order");
  assertDb(directions.error);
  const directionIds = (directions.data ?? []).map((d) => d.id as string);
  const links = directionIds.length
    ? await db
        .from("route_stops")
        .select("direction_id, stop_id, sequence")
        .in("direction_id", directionIds)
        .order("sequence")
        .limit(10_000)
    : { data: [], error: null };
  assertDb(links.error);
  const stopIds = [...new Set((links.data ?? []).map((l) => l.stop_id as string))];
  const stops = stopIds.length
    ? await db.from("stops").select("id, name, latitude, longitude").in("id", stopIds)
    : { data: [], error: null };
  assertDb(stops.error);
  const stopById = new Map((stops.data ?? []).map((s) => [s.id as string, s]));

  return c.json(
    parseOutput(AdminRoutesResponse, {
      routes: (routes.data ?? []).map((route) => ({
        ...route,
        directions: (directions.data ?? [])
          .filter((d) => d.route_id === route.id)
          .map((d) => ({
            id: d.id,
            name: d.name,
            direction_type: d.direction_type,
            stops: (links.data ?? [])
              .filter((l) => l.direction_id === d.id)
              .flatMap((l) => stopById.get(l.stop_id as string) ?? []),
          })),
      })),
    }),
  );
});

adminRoutes.post("/admin/routes/:routeId/decision", async (c) => {
  const routeId = parseInput(Uuid, c.req.param("routeId"), "route id");
  const input = parseInput(RoutePublicationDecisionRequest, await readJson(c.req), "decision");
  const { data, error } = await c.get("userDb").rpc("decide_route_publication", {
    p_route_id: routeId,
    p_decision: input.decision,
    p_note: input.note,
  });
  assertDb(error);
  return c.json(parseOutput(RoutePublicationDecisionResponse, { status: data }));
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
