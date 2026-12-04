import {
  DirectionListResponse,
  DirectionStopsResponse,
  gpsFreshness,
  LiveVehiclesResponse,
  RouteDetailResponse,
  RouteListQuery,
  RouteListResponse,
  Uuid,
} from "@blt/shared";
import { Hono } from "hono";
import type { AppEnv } from "../lib/context";
import { notFound } from "../lib/errors";
import { assertDb, parseInput, parseOutput } from "../lib/validate";

const ROUTE_COLUMNS =
  "id, code, name, description, origin_name, destination_name, transport_mode, province_codes, " +
  "is_demo, operator:operators!inner(id, slug, display_name, is_demo)";
const DIRECTION_COLUMNS =
  "id, route_id, direction_type, name, origin_name, destination_name, geometry, " +
  "geometry_verified, sort_order";

/**
 * Passenger endpoints. They always use the anonymous client — even when a signed-in
 * operator calls them — so the response is exactly the public catalogue and can be cached.
 */
export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/routes", async (c) => {
  const query = parseInput(RouteListQuery, c.req.query(), "query");
  let request = c
    .get("publicDb")
    .from("routes")
    .select(ROUTE_COLUMNS)
    .eq("status", "PUBLISHED")
    .order("code", { ascending: true })
    .order("id", { ascending: true })
    // one extra row tells us whether another page exists
    .range(query.offset, query.offset + query.limit);
  if (query.q) {
    const pattern = `%${query.q}%`;
    request = request.or(
      ["code", "name", "origin_name", "destination_name"]
        .map((column) => `${column}.ilike."${pattern}"`)
        .join(","),
    );
  }
  if (query.province) request = request.contains("province_codes", [query.province]);
  if (query.operator_id) request = request.eq("operator_id", query.operator_id);

  const { data, error } = await request;
  assertDb(error);
  const rows = data ?? [];
  c.header("Cache-Control", "public, max-age=30");
  return c.json(
    parseOutput(RouteListResponse, {
      routes: rows.slice(0, query.limit),
      limit: query.limit,
      offset: query.offset,
      has_more: rows.length > query.limit,
    }),
  );
});

publicRoutes.get("/routes/:routeId", async (c) => {
  const routeId = parseInput(Uuid, c.req.param("routeId"), "routeId");
  const db = c.get("publicDb");
  const [route, directions] = await Promise.all([
    db
      .from("routes")
      .select(ROUTE_COLUMNS)
      .eq("id", routeId)
      .eq("status", "PUBLISHED")
      .maybeSingle(),
    db
      .from("route_directions")
      .select(DIRECTION_COLUMNS)
      .eq("route_id", routeId)
      .order("sort_order"),
  ]);
  assertDb(route.error);
  assertDb(directions.error);
  if (!route.data) throw notFound("route");
  c.header("Cache-Control", "public, max-age=30");
  return c.json(
    parseOutput(RouteDetailResponse, { route: route.data, directions: directions.data ?? [] }),
  );
});

publicRoutes.get("/routes/:routeId/directions", async (c) => {
  const routeId = parseInput(Uuid, c.req.param("routeId"), "routeId");
  const db = c.get("publicDb");
  const route = await db
    .from("routes")
    .select("id")
    .eq("id", routeId)
    .eq("status", "PUBLISHED")
    .maybeSingle();
  assertDb(route.error);
  if (!route.data) throw notFound("route");
  const { data, error } = await db
    .from("route_directions")
    .select(DIRECTION_COLUMNS)
    .eq("route_id", routeId)
    .order("sort_order");
  assertDb(error);
  c.header("Cache-Control", "public, max-age=30");
  return c.json(parseOutput(DirectionListResponse, { directions: data ?? [] }));
});

publicRoutes.get("/directions/:directionId/stops", async (c) => {
  const directionId = parseInput(Uuid, c.req.param("directionId"), "directionId");
  const db = c.get("publicDb");
  // RLS only returns the direction when its route is published.
  const direction = await db
    .from("route_directions")
    .select("id")
    .eq("id", directionId)
    .maybeSingle();
  assertDb(direction.error);
  if (!direction.data) throw notFound("direction");
  const { data, error } = await db
    .from("route_stops")
    .select(
      "sequence, distance_from_start_m, " +
        "stop:stops!inner(id, name, name_en, latitude, longitude, province_code, is_demo)",
    )
    .eq("direction_id", directionId)
    .order("sequence");
  assertDb(error);
  c.header("Cache-Control", "public, max-age=30");
  return c.json(parseOutput(DirectionStopsResponse, { stops: data ?? [] }));
});

/**
 * Latest authorised positions, straight from the public_live_vehicles view. The API adds a
 * freshness label and nothing else: no interpolation, no invented positions, no ETA.
 */
publicRoutes.get("/routes/:routeId/vehicles/live", async (c) => {
  const routeId = parseInput(Uuid, c.req.param("routeId"), "routeId");
  const { data, error } = await c
    .get("publicDb")
    .from("public_live_vehicles")
    .select("*")
    .eq("route_id", routeId)
    .limit(200);
  assertDb(error);
  const now = c.get("deps").now?.() ?? new Date();
  const vehicles = ((data ?? []) as { recorded_at: string }[]).map((row) => ({
    ...row,
    freshness: gpsFreshness(new Date(row.recorded_at), now),
  }));
  c.header("Cache-Control", "public, max-age=5");
  return c.json(parseOutput(LiveVehiclesResponse, { vehicles, server_time: now.toISOString() }));
});
