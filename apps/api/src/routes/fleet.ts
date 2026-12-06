import {
  CreatedResponse,
  DeviceInput,
  DevicesResponse,
  DirectionInput,
  OkResponse,
  OperatorDirectionOptionsResponse,
  OperatorRouteDetailResponse,
  OperatorStopResponse,
  OperatorStopsResponse,
  SetDirectionStopsRequest,
  StopInput,
  TripAction,
  TripInput,
  TripsResponse,
  UpdateRouteRequest,
  Uuid,
  VehicleInput,
  VehiclesResponse,
  type RoutePublicationIssue,
} from "@blt/shared";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../lib/context";
import { HttpError, notFound } from "../lib/errors";
import { requireUser } from "../lib/middleware";
import { assertDb, parseInput, parseOutput, readJson } from "../lib/validate";

/**
 * Route editor, fleet and trips for the operator portal. As everywhere in the portal the
 * `:operatorId` only selects a tenant: every statement runs with the caller's JWT and is
 * additionally filtered by `operator_id`, so RLS decides what is visible and writable.
 * A write that touches zero rows means "not yours or not allowed in this state".
 */
export const fleetRoutes = new Hono<AppEnv>();
fleetRoutes.use("/operators/*", requireUser);

type C = Context<AppEnv>;
const ok = (c: C) => c.json(parseOutput(OkResponse, { ok: true }));
const created = (c: C, id: unknown) => c.json(parseOutput(CreatedResponse, { id }), 201);
const param = (c: C, name: string) => parseInput(Uuid, c.req.param(name), name);
const operatorId = (c: C) => param(c, "operatorId");
const denied = () => new HttpError("FORBIDDEN", "not allowed", "forbidden");

const ROUTE_COLUMNS =
  "id, code, name, description, origin_name, destination_name, transport_mode, province_codes, status, is_demo, published_at, publish_requested_at, publication_note";
const STOP_COLUMNS = "id, name, name_en, latitude, longitude, province_code, is_demo";
const VEHICLE_COLUMNS =
  "id, fleet_number, public_label, registration_number, vehicle_type, capacity, status, is_demo";
const DEVICE_COLUMNS = "id, vehicle_id, device_type, label, status, last_seen_at";

// ------------------------------------------------------------------ route editor
fleetRoutes.get("/operators/:operatorId/routes/:routeId", async (c) => {
  const id = operatorId(c);
  const routeId = param(c, "routeId");
  const db = c.get("userDb");
  const [route, operator, directions] = await Promise.all([
    db.from("routes").select(ROUTE_COLUMNS).eq("id", routeId).eq("operator_id", id).maybeSingle(),
    db.from("operators").select("status").eq("id", id).maybeSingle(),
    db
      .from("route_directions")
      .select("id, direction_type, name, origin_name, destination_name, sort_order")
      .eq("route_id", routeId)
      .eq("operator_id", id)
      .order("sort_order")
      .order("created_at"),
  ]);
  assertDb(route.error);
  assertDb(operator.error);
  assertDb(directions.error);
  if (!route.data) throw notFound("route");

  const directionIds = (directions.data ?? []).map((d) => d.id as string);
  const links = directionIds.length
    ? await db
        .from("route_stops")
        .select("direction_id, stop_id, sequence")
        .in("direction_id", directionIds)
        .order("sequence")
    : { data: [], error: null };
  assertDb(links.error);
  const stopIds = [...new Set((links.data ?? []).map((l) => l.stop_id as string))];
  const stops = stopIds.length
    ? await db.from("stops").select(STOP_COLUMNS).in("id", stopIds)
    : { data: [], error: null };
  assertDb(stops.error);
  const stopById = new Map((stops.data ?? []).map((s) => [s.id as string, s]));

  const detailed = (directions.data ?? []).map((direction) => ({
    ...direction,
    stops: (links.data ?? [])
      .filter((l) => l.direction_id === direction.id && stopById.has(l.stop_id as string))
      .map((l) => ({ sequence: l.sequence, stop: stopById.get(l.stop_id as string) })),
  }));
  // Mirrors app_private.route_publication_issues(); the database re-checks on request.
  const issues: RoutePublicationIssue[] = [];
  if (detailed.length === 0) issues.push("no_directions");
  if (detailed.some((d) => d.stops.length < 2)) issues.push("direction_needs_stops");
  if (operator.data?.status !== "APPROVED") issues.push("operator_not_approved");

  return c.json(
    parseOutput(OperatorRouteDetailResponse, { route: route.data, directions: detailed, issues }),
  );
});

fleetRoutes.patch("/operators/:operatorId/routes/:routeId", async (c) => {
  const input = parseInput(UpdateRouteRequest, await readJson(c.req), "route");
  const { data, error } = await c
    .get("userDb")
    .from("routes")
    .update(input)
    .eq("id", param(c, "routeId"))
    .eq("operator_id", operatorId(c))
    .select("id");
  assertDb(error);
  if (!data?.length) throw denied();
  return ok(c);
});

for (const [path, fn] of [
  ["request-publication", "request_route_publication"],
  ["unpublish", "unpublish_route"],
] as const) {
  fleetRoutes.post(`/operators/:operatorId/routes/:routeId/${path}`, async (c) => {
    operatorId(c);
    const { error } = await c.get("userDb").rpc(fn, { p_route_id: param(c, "routeId") });
    assertDb(error);
    return ok(c);
  });
}

// ------------------------------------------------------------------ directions
fleetRoutes.get("/operators/:operatorId/directions", async (c) => {
  const id = operatorId(c);
  const db = c.get("userDb");
  const [directions, routes] = await Promise.all([
    db
      .from("route_directions")
      .select("id, name, direction_type, route_id, sort_order")
      .eq("operator_id", id)
      .order("sort_order"),
    db.from("routes").select("id, code, name, status").eq("operator_id", id).order("code"),
  ]);
  assertDb(directions.error);
  assertDb(routes.error);
  return c.json(
    parseOutput(OperatorDirectionOptionsResponse, {
      directions: (routes.data ?? []).flatMap((route) =>
        (directions.data ?? [])
          .filter((d) => d.route_id === route.id)
          .map((d) => ({ id: d.id, name: d.name, direction_type: d.direction_type, route })),
      ),
    }),
  );
});

const NOT_DRAFT = () => new HttpError("CONFLICT", "route not draft", "route_not_draft");

fleetRoutes.post("/operators/:operatorId/routes/:routeId/directions", async (c) => {
  const id = operatorId(c);
  const routeId = param(c, "routeId");
  const input = parseInput(DirectionInput, await readJson(c.req), "direction");
  const db = c.get("userDb");
  const existing = await db
    .from("route_directions")
    .select("sort_order")
    .eq("route_id", routeId)
    .eq("operator_id", id);
  assertDb(existing.error);
  if ((existing.data?.length ?? 0) >= 4) {
    throw new HttpError("CONFLICT", "too many directions", "too_many_directions");
  }
  const next = Math.max(-1, ...(existing.data ?? []).map((d) => d.sort_order as number)) + 1;
  const { data, error } = await db
    .from("route_directions")
    .insert({ ...input, route_id: routeId, operator_id: id, sort_order: next })
    .select("id")
    .single();
  // RLS refuses the insert unless the caller manages this operator and the route is a draft.
  if (error?.code === "42501") throw NOT_DRAFT();
  assertDb(error);
  return created(c, data?.id);
});

fleetRoutes.patch("/operators/:operatorId/directions/:directionId", async (c) => {
  const input = parseInput(DirectionInput, await readJson(c.req), "direction");
  const { data, error } = await c
    .get("userDb")
    .from("route_directions")
    .update(input)
    .eq("id", param(c, "directionId"))
    .eq("operator_id", operatorId(c))
    .select("id");
  assertDb(error);
  if (!data?.length) throw NOT_DRAFT();
  return ok(c);
});

fleetRoutes.delete("/operators/:operatorId/directions/:directionId", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("route_directions")
    .delete()
    .eq("id", param(c, "directionId"))
    .eq("operator_id", operatorId(c))
    .select("id");
  assertDb(error);
  if (!data?.length) throw NOT_DRAFT();
  return ok(c);
});

// PUT replaces the whole ordered list in one transaction (see public.set_direction_stops).
fleetRoutes.put("/operators/:operatorId/directions/:directionId/stops", async (c) => {
  operatorId(c);
  const input = parseInput(SetDirectionStopsRequest, await readJson(c.req), "stop list");
  const { error } = await c.get("userDb").rpc("set_direction_stops", {
    p_direction_id: param(c, "directionId"),
    p_stop_ids: input.stop_ids,
  });
  assertDb(error);
  return ok(c);
});

// ------------------------------------------------------------------ stops
fleetRoutes.get("/operators/:operatorId/stops", async (c) => {
  const id = operatorId(c);
  const db = c.get("userDb");
  const [stops, links] = await Promise.all([
    db.from("stops").select(STOP_COLUMNS).eq("operator_id", id).order("name").limit(1000),
    db.from("route_stops").select("stop_id, direction_id").eq("operator_id", id).limit(5000),
  ]);
  assertDb(stops.error);
  assertDb(links.error);
  const usage = new Map<string, Set<string>>();
  for (const link of links.data ?? []) {
    const set = usage.get(link.stop_id as string) ?? new Set<string>();
    set.add(link.direction_id as string);
    usage.set(link.stop_id as string, set);
  }
  return c.json(
    parseOutput(OperatorStopsResponse, {
      stops: (stops.data ?? []).map((stop) => ({
        ...stop,
        used_by_directions: usage.get(stop.id as string)?.size ?? 0,
      })),
    }),
  );
});

fleetRoutes.post("/operators/:operatorId/stops", async (c) => {
  const id = operatorId(c);
  const input = parseInput(StopInput, await readJson(c.req), "stop");
  const { data, error } = await c
    .get("userDb")
    .from("stops")
    // is_demo is never client-controlled: a stop typed in here is the operator's real data.
    .insert({ ...input, operator_id: id })
    .select(STOP_COLUMNS)
    .single();
  assertDb(error);
  return c.json(parseOutput(OperatorStopResponse, { stop: data }), 201);
});

const STOP_LOCKED = () => new HttpError("CONFLICT", "stop is published", "stop_in_published_route");

fleetRoutes.patch("/operators/:operatorId/stops/:stopId", async (c) => {
  const input = parseInput(StopInput, await readJson(c.req), "stop");
  const { data, error } = await c
    .get("userDb")
    .from("stops")
    .update(input)
    .eq("id", param(c, "stopId"))
    .eq("operator_id", operatorId(c))
    .select(STOP_COLUMNS);
  assertDb(error);
  // RLS hides stops of public routes from updates: passengers must not see them move.
  if (!data?.[0]) throw STOP_LOCKED();
  return c.json(parseOutput(OperatorStopResponse, { stop: data[0] }));
});

fleetRoutes.delete("/operators/:operatorId/stops/:stopId", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("stops")
    .delete()
    .eq("id", param(c, "stopId"))
    .eq("operator_id", operatorId(c))
    .select("id");
  assertDb(error);
  if (!data?.length) throw STOP_LOCKED();
  return ok(c);
});

// ------------------------------------------------------------------ vehicles & devices
/** Generic CRUD for a tenant-owned table whose rows the caller's role may manage. */
function crud(opts: {
  path: string;
  table: "vehicles" | "gps_devices";
  columns: string;
  order: string;
  input: typeof VehicleInput | typeof DeviceInput;
  list: (rows: unknown[]) => unknown;
}) {
  const base = `/operators/:operatorId/${opts.path}`;
  fleetRoutes.get(base, async (c) => {
    const { data, error } = await c
      .get("userDb")
      .from(opts.table)
      .select(opts.columns)
      .eq("operator_id", operatorId(c))
      .order(opts.order)
      .limit(1000);
    assertDb(error);
    return c.json(opts.list(data ?? []));
  });
  fleetRoutes.post(base, async (c) => {
    const id = operatorId(c);
    const input = parseInput(opts.input, await readJson(c.req), opts.path);
    const { data, error } = await c
      .get("userDb")
      .from(opts.table)
      .insert({ ...input, operator_id: id })
      .select("id")
      .single();
    assertDb(error);
    return created(c, data?.id);
  });
  fleetRoutes.patch(`${base}/:itemId`, async (c) => {
    const input = parseInput(opts.input, await readJson(c.req), opts.path);
    const { data, error } = await c
      .get("userDb")
      .from(opts.table)
      .update(input)
      .eq("id", param(c, "itemId"))
      .eq("operator_id", operatorId(c))
      .select("id");
    assertDb(error);
    if (!data?.length) throw denied();
    return ok(c);
  });
  fleetRoutes.delete(`${base}/:itemId`, async (c) => {
    const { data, error } = await c
      .get("userDb")
      .from(opts.table)
      .delete()
      .eq("id", param(c, "itemId"))
      .eq("operator_id", operatorId(c))
      .select("id");
    assertDb(error);
    if (!data?.length) throw denied();
    return ok(c);
  });
}

crud({
  path: "vehicles",
  table: "vehicles",
  columns: VEHICLE_COLUMNS,
  order: "fleet_number",
  input: VehicleInput,
  list: (vehicles) => parseOutput(VehiclesResponse, { vehicles }),
});
// Device secrets (gps_device_credentials) are issued in Phase 4 and never pass through here.
crud({
  path: "devices",
  table: "gps_devices",
  columns: DEVICE_COLUMNS,
  order: "label",
  input: DeviceInput,
  list: (devices) => parseOutput(DevicesResponse, { devices }),
});

// ------------------------------------------------------------------ trips
fleetRoutes.get("/operators/:operatorId/trips", async (c) => {
  const id = operatorId(c);
  const db = c.get("userDb");
  const trips = await db
    .from("trips")
    .select(
      "id, status, public_tracking, scheduled_start_at, actual_start_at, actual_end_at, created_at, vehicle_id, direction_id",
    )
    .eq("operator_id", id)
    .order("created_at", { ascending: false })
    .limit(100);
  assertDb(trips.error);
  const rows = trips.data ?? [];
  if (rows.length === 0) return c.json(parseOutput(TripsResponse, { trips: [] }));

  const [vehicles, directions, routes] = await Promise.all([
    db.from("vehicles").select("id, fleet_number, public_label").eq("operator_id", id),
    db.from("route_directions").select("id, name, route_id").eq("operator_id", id),
    db.from("routes").select("id, code, name, status").eq("operator_id", id),
  ]);
  assertDb(vehicles.error);
  assertDb(directions.error);
  assertDb(routes.error);
  const byId = <T extends { id: unknown }>(list: T[] | null) =>
    new Map((list ?? []).map((item) => [item.id as string, item]));
  const vehicleById = byId(vehicles.data);
  const directionById = byId(directions.data);
  const routeById = byId(routes.data);

  return c.json(
    parseOutput(TripsResponse, {
      trips: rows.flatMap((trip) => {
        const vehicle = vehicleById.get(trip.vehicle_id as string);
        const direction = directionById.get(trip.direction_id as string);
        const route = direction && routeById.get(direction.route_id as string);
        if (!vehicle || !direction || !route) return [];
        return [{ ...trip, vehicle, direction: { id: direction.id, name: direction.name }, route }];
      }),
    }),
  );
});

fleetRoutes.post("/operators/:operatorId/trips", async (c) => {
  const id = operatorId(c);
  const input = parseInput(TripInput, await readJson(c.req), "trip");
  const { data, error } = await c
    .get("userDb")
    .from("trips")
    // Always SCHEDULED: starting is a separate, checked transition.
    .insert({ ...input, operator_id: id, status: "SCHEDULED" })
    .select("id")
    .single();
  assertDb(error);
  return created(c, data?.id);
});

const statusByAction = { start: "ACTIVE", complete: "COMPLETED", cancel: "CANCELLED" } as const;

fleetRoutes.post("/operators/:operatorId/trips/:tripId/:action", async (c) => {
  const action = parseInput(TripAction, c.req.param("action"), "action");
  const { data, error } = await c
    .get("userDb")
    .from("trips")
    .update({ status: statusByAction[action] })
    .eq("id", param(c, "tripId"))
    .eq("operator_id", operatorId(c))
    .select("id");
  // The unique index allows one ACTIVE trip per vehicle.
  if (error?.code === "23505") {
    throw new HttpError("CONFLICT", "vehicle already on a trip", "vehicle_busy");
  }
  assertDb(error);
  if (!data?.length) throw denied();
  return ok(c);
});

fleetRoutes.delete("/operators/:operatorId/trips/:tripId", async (c) => {
  const { data, error } = await c
    .get("userDb")
    .from("trips")
    .delete()
    .eq("id", param(c, "tripId"))
    .eq("operator_id", operatorId(c))
    .select("id");
  assertDb(error);
  // RLS only lets SCHEDULED trips be deleted; history is kept.
  if (!data?.length) throw new HttpError("CONFLICT", "not editable", "not_editable");
  return ok(c);
});
