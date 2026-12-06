import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const env = {
  ENVIRONMENT: "development",
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_ANON_KEY: "anon-key-anon-key-anon-key",
  ALLOWED_ORIGINS: "https://app.example",
};
const OPERATOR = "11111111-1111-4111-8111-111111111111";
const USER = "33333333-3333-4333-8333-333333333333";

type Handler = (url: URL, body: unknown, request: Request) => unknown;
const one = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

function fakeSupabase(handlers: Record<string, Handler>) {
  const calls: { url: URL; method: string; headers: Headers; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    const url = new URL(request.url);
    const text = await request.text();
    const body: unknown = text ? JSON.parse(text) : undefined;
    calls.push({ url, method: request.method, headers: request.headers, body });
    if (url.pathname === "/auth/v1/user") return Response.json({ id: USER, aud: "authenticated" });
    const handler = handlers[url.pathname];
    if (!handler) return Response.json({ message: "not mocked" }, { status: 500 });
    const result = handler(url, body, request);
    return result instanceof Response ? result : Response.json(result);
  };
  return { fetchImpl, calls };
}
const dbError = (message: string, code = "P0001", status = 400) =>
  Response.json({ message, code, details: null, hint: null }, { status });

const call = (
  fetchImpl: typeof fetch,
  method: string,
  path: string,
  body?: unknown,
  token: string | null = "good-token",
) =>
  createApp({ fetch: fetchImpl }).request(
    `/api/v1${path}`,
    {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (res: Response): Promise<any> => res.json();

const ROUTE = "55555555-5555-4555-8555-555555555555";
const DIR = "66666666-6666-4666-8666-666666666666";
const STOP1 = "77777777-7777-4777-8777-777777777771";
const STOP2 = "77777777-7777-4777-8777-777777777772";
const VEHICLE = "88888888-8888-4888-8888-888888888888";
const TRIP = "99999999-9999-4999-8999-999999999999";
const base = `/operators/${OPERATOR}`;

const routeRow = {
  id: ROUTE,
  code: "R1",
  name: "Route one",
  description: null,
  origin_name: "A",
  destination_name: "B",
  transport_mode: "BUS",
  province_codes: ["TH-10"],
  status: "DRAFT",
  is_demo: false,
  published_at: null,
  publish_requested_at: null,
  publication_note: null,
};
const stop = (id: string, name: string) => ({
  id,
  name,
  name_en: null,
  latitude: 13.75,
  longitude: 100.5,
  province_code: null,
  is_demo: false,
});

describe("route editor", () => {
  const detailHandlers = (links: unknown[], operatorStatus = "APPROVED") => ({
    "/rest/v1/routes": () => one(routeRow),
    "/rest/v1/operators": () => one({ status: operatorStatus }),
    "/rest/v1/route_directions": () => [
      {
        id: DIR,
        direction_type: "OUTBOUND",
        name: "Out",
        origin_name: null,
        destination_name: null,
        sort_order: 0,
      },
    ],
    "/rest/v1/route_stops": () => links,
    "/rest/v1/stops": () => [stop(STOP1, "One"), stop(STOP2, "Two")],
  });

  it("returns directions with ordered stops and says why a route is not ready", async () => {
    const notReady = fakeSupabase(
      detailHandlers([{ direction_id: DIR, stop_id: STOP1, sequence: 1 }], "PENDING"),
    );
    const res = await call(notReady.fetchImpl, "GET", `${base}/routes/${ROUTE}`);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.issues).toEqual(["direction_needs_stops", "operator_not_approved"]);
    expect(body.directions[0].stops).toHaveLength(1);
    // Scoped to the tenant in the URL and sent with the caller's token, never a service key.
    const routeCall = notReady.calls.find((c) => c.url.pathname === "/rest/v1/routes")!;
    expect(routeCall.url.searchParams.get("operator_id")).toBe(`eq.${OPERATOR}`);
    expect(routeCall.headers.get("authorization")).toBe("Bearer good-token");

    const ready = fakeSupabase(
      detailHandlers([
        { direction_id: DIR, stop_id: STOP2, sequence: 1 },
        { direction_id: DIR, stop_id: STOP1, sequence: 2 },
      ]),
    );
    const readyBody = await json(await call(ready.fetchImpl, "GET", `${base}/routes/${ROUTE}`));
    expect(readyBody.issues).toEqual([]);
    expect(
      readyBody.directions[0].stops.map((s: { stop: { name: string } }) => s.stop.name),
    ).toEqual(["Two", "One"]);
  });

  it("is a 404 for a route RLS does not show", async () => {
    const { fetchImpl } = fakeSupabase({
      ...detailHandlers([]),
      "/rest/v1/routes": () => one(null),
    });
    expect((await call(fetchImpl, "GET", `${base}/routes/${ROUTE}`)).status).toBe(404);
  });

  it("never lets the client set code, mode, status or publication fields on a route", async () => {
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/routes": () => [{ id: ROUTE }] });
    const res = await call(fetchImpl, "PATCH", `${base}/routes/${ROUTE}`, {
      name: " New name ",
      province_codes: ["TH-10"],
      code: "HACK",
      status: "PUBLISHED",
      published_at: "2026-01-01T00:00:00Z",
      publish_requested_at: "2026-01-01T00:00:00Z",
      is_demo: true,
    });
    expect(res.status).toBe(200);
    expect(calls.find((c) => c.method === "PATCH")!.body).toEqual({
      name: "New name",
      description: null,
      origin_name: null,
      destination_name: null,
      province_codes: ["TH-10"],
    });
  });

  it("replaces a stop list through the transactional function and keeps its error keys", async () => {
    const okCase = fakeSupabase({ "/rest/v1/rpc/set_direction_stops": () => one(2) });
    const res = await call(okCase.fetchImpl, "PUT", `${base}/directions/${DIR}/stops`, {
      stop_ids: [STOP1, STOP2],
    });
    expect(res.status).toBe(200);
    expect(okCase.calls.at(-1)!.body).toEqual({ p_direction_id: DIR, p_stop_ids: [STOP1, STOP2] });

    const locked = fakeSupabase({
      "/rest/v1/rpc/set_direction_stops": () => dbError("BLT:route_not_draft"),
    });
    const lockedRes = await call(locked.fetchImpl, "PUT", `${base}/directions/${DIR}/stops`, {
      stop_ids: [STOP1],
    });
    expect(lockedRes.status).toBe(409);
    expect((await json(lockedRes)).error.key).toBe("route_not_draft");

    const bad = await call(okCase.fetchImpl, "PUT", `${base}/directions/${DIR}/stops`, {
      stop_ids: ["nope"],
    });
    expect(bad.status).toBe(400);
  });

  it("maps publication workflow errors", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/rpc/request_route_publication": () => dbError("BLT:route_not_ready"),
      "/rest/v1/rpc/unpublish_route": () => dbError("BLT:route_has_active_trips"),
    });
    const request = await call(fetchImpl, "POST", `${base}/routes/${ROUTE}/request-publication`);
    expect(request.status).toBe(409);
    expect((await json(request)).error.key).toBe("route_not_ready");
    expect(calls.at(-1)!.body).toEqual({ p_route_id: ROUTE });
    const unpublish = await call(fetchImpl, "POST", `${base}/routes/${ROUTE}/unpublish`);
    expect((await json(unpublish)).error.key).toBe("route_has_active_trips");
  });
});

describe("stops", () => {
  it("rejects coordinates outside Thailand before touching the database", async () => {
    const { fetchImpl, calls } = fakeSupabase({});
    for (const coords of [
      { latitude: 0, longitude: 0 },
      { latitude: 100.5, longitude: 13.7 }, // swapped
      { latitude: "13.7", longitude: 100.5 },
      { latitude: 13.7 },
    ]) {
      const res = await call(fetchImpl, "POST", `${base}/stops`, { name: "Stop", ...coords });
      expect(res.status).toBe(400);
    }
    expect(calls.some((c) => c.url.pathname.startsWith("/rest/"))).toBe(false);
  });

  it("creates a stop for the tenant in the URL and never accepts is_demo", async () => {
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/stops": () => one(stop(STOP1, "One")) });
    const res = await call(fetchImpl, "POST", `${base}/stops`, {
      name: "One",
      latitude: 13.75,
      longitude: 100.5,
      is_demo: true,
      operator_id: "00000000-0000-4000-8000-000000000000",
    });
    expect(res.status).toBe(201);
    expect(calls.at(-1)!.body).toEqual({
      name: "One",
      name_en: null,
      latitude: 13.75,
      longitude: 100.5,
      province_code: null,
      operator_id: OPERATOR,
    });
  });

  it("reports a stop that is still part of a route as in use", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/stops": () => dbError("violates foreign key constraint", "23503", 409),
    });
    const res = await call(fetchImpl, "DELETE", `${base}/stops/${STOP1}`);
    expect(res.status).toBe(409);
    const body = await json(res);
    expect(body.error.key).toBe("in_use");
    expect(JSON.stringify(body)).not.toContain("constraint");
  });

  it("counts how many directions use each stop", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/stops": () => [stop(STOP1, "One"), stop(STOP2, "Two")],
      "/rest/v1/route_stops": () => [
        { stop_id: STOP1, direction_id: DIR },
        { stop_id: STOP1, direction_id: DIR },
      ],
    });
    const body = await json(await call(fetchImpl, "GET", `${base}/stops`));
    expect(body.stops.map((s: { used_by_directions: number }) => s.used_by_directions)).toEqual([
      1, 0,
    ]);
  });
});

describe("fleet and trips", () => {
  it("requires sign-in everywhere", async () => {
    const { fetchImpl } = fakeSupabase({});
    for (const path of ["vehicles", "devices", "trips", "stops", `routes/${ROUTE}`]) {
      expect((await call(fetchImpl, "GET", `${base}/${path}`, undefined, null)).status).toBe(401);
    }
  });

  it("creates vehicles in the URL's tenant and reports duplicates", async () => {
    const created = fakeSupabase({ "/rest/v1/vehicles": () => one({ id: VEHICLE }) });
    const res = await call(created.fetchImpl, "POST", `${base}/vehicles`, {
      fleet_number: " 12 ",
      vehicle_type: "BUS",
      capacity: 40,
    });
    expect(res.status).toBe(201);
    expect(created.calls.at(-1)!.body).toMatchObject({
      fleet_number: "12",
      operator_id: OPERATOR,
      status: "ACTIVE",
      registration_number: null,
    });
    const dup = fakeSupabase({
      "/rest/v1/vehicles": () => dbError("duplicate key", "23505", 409),
    });
    const dupRes = await call(dup.fetchImpl, "POST", `${base}/vehicles`, {
      fleet_number: "12",
      vehicle_type: "BUS",
    });
    expect((await json(dupRes)).error.key).toBe("duplicate");
  });

  it("devices never expose or accept credentials", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/gps_devices": () => one({ id: VEHICLE }),
    });
    await call(fetchImpl, "POST", `${base}/devices`, {
      label: "Phone",
      device_type: "DRIVER_PHONE",
      secret_hash: "x",
      last_seen_at: "2026-01-01T00:00:00Z",
    });
    expect(calls.at(-1)!.body).toEqual({
      label: "Phone",
      device_type: "DRIVER_PHONE",
      vehicle_id: null,
      status: "ACTIVE",
      operator_id: OPERATOR,
    });
    expect(calls.every((c) => !c.url.pathname.includes("credentials"))).toBe(true);
  });

  it("always creates trips as SCHEDULED", async () => {
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/trips": () => one({ id: TRIP }) });
    const res = await call(fetchImpl, "POST", `${base}/trips`, {
      vehicle_id: VEHICLE,
      direction_id: DIR,
      status: "ACTIVE",
      actual_start_at: "2020-01-01T00:00:00Z",
    });
    expect(res.status).toBe(201);
    expect(calls.at(-1)!.body).toEqual({
      vehicle_id: VEHICLE,
      direction_id: DIR,
      scheduled_start_at: null,
      public_tracking: true,
      operator_id: OPERATOR,
      status: "SCHEDULED",
    });
  });

  it("maps trip transitions and their failures", async () => {
    const started = fakeSupabase({ "/rest/v1/trips": () => [{ id: TRIP }] });
    expect((await call(started.fetchImpl, "POST", `${base}/trips/${TRIP}/start`)).status).toBe(200);
    expect(started.calls.at(-1)!.body).toEqual({ status: "ACTIVE" });
    expect((await call(started.fetchImpl, "POST", `${base}/trips/${TRIP}/teleport`)).status).toBe(
      400,
    );

    const cases: [Response, number, string][] = [
      [dbError("BLT:route_not_published"), 409, "route_not_published"],
      [dbError("BLT:invalid_transition"), 409, "invalid_transition"],
      [dbError("duplicate key", "23505", 409), 409, "vehicle_busy"],
    ];
    for (const [response, status, key] of cases) {
      const { fetchImpl } = fakeSupabase({ "/rest/v1/trips": () => response.clone() });
      const res = await call(fetchImpl, "POST", `${base}/trips/${TRIP}/start`);
      expect(res.status).toBe(status);
      expect((await json(res)).error.key).toBe(key);
    }
    const hidden = fakeSupabase({ "/rest/v1/trips": () => [] });
    expect((await call(hidden.fetchImpl, "POST", `${base}/trips/${TRIP}/start`)).status).toBe(403);
  });

  it("lists trips joined to vehicle, direction and route", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/trips": () => [
        {
          id: TRIP,
          status: "SCHEDULED",
          public_tracking: true,
          scheduled_start_at: null,
          actual_start_at: null,
          actual_end_at: null,
          created_at: "2026-12-06T00:00:00Z",
          vehicle_id: VEHICLE,
          direction_id: DIR,
        },
      ],
      "/rest/v1/vehicles": () => [{ id: VEHICLE, fleet_number: "12", public_label: null }],
      "/rest/v1/route_directions": () => [{ id: DIR, name: "Out", route_id: ROUTE }],
      "/rest/v1/routes": () => [{ id: ROUTE, code: "R1", name: "Route one", status: "PUBLISHED" }],
    });
    const body = await json(await call(fetchImpl, "GET", `${base}/trips`));
    expect(body.trips[0]).toMatchObject({
      vehicle: { fleet_number: "12" },
      direction: { name: "Out" },
      route: { code: "R1" },
    });
    expect(body.trips[0].vehicle_id).toBeUndefined();
  });
});

describe("admin route publication", () => {
  const admin = { "/rest/v1/platform_admins": () => one({ user_id: USER }) };

  it("is forbidden for non-admins", async () => {
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/platform_admins": () => one(null) });
    const res = await call(fetchImpl, "POST", `/admin/routes/${ROUTE}/decision`, {
      decision: "PUBLISH",
    });
    expect(res.status).toBe(403);
    expect(calls.some((c) => c.url.pathname.includes("/rpc/"))).toBe(false);
  });

  it("publishes through the audited function and keeps its error keys", async () => {
    const okCase = fakeSupabase({
      ...admin,
      "/rest/v1/rpc/decide_route_publication": () => one("PUBLISHED"),
    });
    const res = await call(okCase.fetchImpl, "POST", `/admin/routes/${ROUTE}/decision`, {
      decision: "PUBLISH",
    });
    expect(await json(res)).toEqual({ status: "PUBLISHED" });
    expect(okCase.calls.at(-1)!.body).toEqual({
      p_route_id: ROUTE,
      p_decision: "PUBLISH",
      p_note: null,
    });
    const notReady = fakeSupabase({
      ...admin,
      "/rest/v1/rpc/decide_route_publication": () => dbError("BLT:route_not_ready"),
    });
    const bad = await call(notReady.fetchImpl, "POST", `/admin/routes/${ROUTE}/decision`, {
      decision: "PUBLISH",
    });
    expect(bad.status).toBe(409);
    const invalid = await call(okCase.fetchImpl, "POST", `/admin/routes/${ROUTE}/decision`, {
      decision: "DELETE",
    });
    expect(invalid.status).toBe(400);
  });

  it("lists the publication queue with every stop the reviewer must check", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      ...admin,
      "/rest/v1/routes": () => [
        {
          ...routeRow,
          publish_requested_at: "2026-12-06T00:00:00Z",
          operator: { id: OPERATOR, display_name: "Op", status: "APPROVED" },
        },
      ],
      "/rest/v1/route_directions": () => [
        { id: DIR, route_id: ROUTE, name: "Out", direction_type: "OUTBOUND", sort_order: 0 },
      ],
      "/rest/v1/route_stops": () => [
        { direction_id: DIR, stop_id: STOP1, sequence: 1 },
        { direction_id: DIR, stop_id: STOP2, sequence: 2 },
      ],
      "/rest/v1/stops": () => [stop(STOP1, "One"), stop(STOP2, "Two")],
    });
    const res = await call(fetchImpl, "GET", "/admin/routes");
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.routes[0].directions[0].stops).toEqual([
      { name: "One", latitude: 13.75, longitude: 100.5 },
      { name: "Two", latitude: 13.75, longitude: 100.5 },
    ]);
    const list = calls.find((c) => c.url.pathname === "/rest/v1/routes")!;
    expect(list.url.searchParams.get("status")).toBe("eq.DRAFT");
    expect(list.url.searchParams.get("publish_requested_at")).toBe("not.is.null");
  });
});
