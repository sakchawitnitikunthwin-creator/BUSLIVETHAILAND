import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const env = {
  ENVIRONMENT: "development",
  SUPABASE_URL: "https://project.supabase.test",
  SUPABASE_ANON_KEY: "anon-key-anon-key-anon-key",
  ALLOWED_ORIGINS: "https://app.example",
};

const OPERATOR = "11111111-1111-4111-8111-111111111111";
const ROUTE = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const routeRow = {
  id: ROUTE,
  code: "T1",
  name: "Test route",
  description: null,
  origin_name: "A",
  destination_name: "B",
  transport_mode: "BUS",
  province_codes: ["TH-10"],
  is_demo: true,
  operator: { id: OPERATOR, slug: "op", display_name: "Op", is_demo: true },
};

type Handler = (url: URL, init: RequestInit | undefined) => unknown;

/** A fake Supabase HTTP backend: records every request and answers from `handlers`. */
function fakeSupabase(handlers: Record<string, Handler>) {
  const calls: { url: URL; headers: Headers }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    const url = new URL(request.url);
    calls.push({ url, headers: request.headers });
    const handler = handlers[url.pathname];
    if (!handler) return Response.json({ message: "not mocked" }, { status: 500 });
    const body = handler(url, init);
    if (body instanceof Response) return body;
    return Response.json(body);
  };
  return { fetchImpl, calls };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (res: Response): Promise<any> => res.json();

const get = (app: ReturnType<typeof createApp>, path: string, headers?: Record<string, string>) =>
  app.request(path, { headers }, env);

describe("health and plumbing", () => {
  it("GET /api/v1/health", async () => {
    const app = createApp({ now: () => new Date("2026-01-01T00:00:00Z") });
    const res = await get(app, "/api/v1/health");
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({
      status: "ok",
      service: "bus-live-thailand-api",
      environment: "development",
      time: "2026-01-01T00:00:00.000Z",
    });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("returns a JSON 404 for unknown endpoints", async () => {
    const res = await get(createApp(), "/api/v1/nope");
    expect(res.status).toBe(404);
    expect((await json(res)).error.code).toBe("NOT_FOUND");
  });

  it("fails closed, without leaking values, when env is invalid", async () => {
    const res = await createApp().request("/api/v1/health", {}, { SUPABASE_URL: "secret-bad" });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toContain("misconfigured");
    expect(text).not.toContain("secret-bad");
  });

  it("only allows configured CORS origins", async () => {
    const app = createApp();
    const ok = await get(app, "/api/v1/health", { Origin: "https://app.example" });
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://app.example");
    const bad = await get(app, "/api/v1/health", { Origin: "https://evil.example" });
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("GET /api/v1/routes", () => {
  it("lists published routes using the anon key and reports has_more", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/routes": () => [routeRow, { ...routeRow, id: OPERATOR, code: "T2" }],
    });
    const res = await get(createApp({ fetch: fetchImpl }), "/api/v1/routes?limit=1", {
      // A caller's token must NOT be forwarded on public endpoints.
      Authorization: "Bearer user-token",
    });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.routes).toHaveLength(1);
    expect(body.has_more).toBe(true);
    expect(res.headers.get("cache-control")).toContain("public");

    const call = calls[0]!;
    expect(call.url.searchParams.get("status")).toBe("eq.PUBLISHED");
    expect(call.headers.get("authorization")).toBe(`Bearer ${env.SUPABASE_ANON_KEY}`);
  });

  it("turns search and filters into safe PostgREST filters", async () => {
    const { fetchImpl, calls } = fakeSupabase({ "/rest/v1/routes": () => [] });
    const res = await get(
      createApp({ fetch: fetchImpl }),
      `/api/v1/routes?q=${encodeURIComponent("80),id.neq.(x")}&province=TH-10&operator_id=${OPERATOR}`,
    );
    expect(res.status).toBe(200);
    const params = calls[0]!.url.searchParams;
    const or = params.get("or")!;
    expect(or).toContain('code.ilike."%80 id.neq. x%"');
    expect(or.match(/ilike/g)).toHaveLength(4); // nothing injected a fifth condition
    expect(params.get("province_codes")).toBe("cs.{TH-10}");
    expect(params.get("operator_id")).toBe(`eq.${OPERATOR}`);
  });

  it.each(["limit=0", "limit=999", "offset=-1", "province=bangkok", "operator_id=abc"])(
    "rejects invalid query %s with 400",
    async (qs) => {
      const res = await get(createApp(), `/api/v1/routes?${qs}`);
      expect(res.status).toBe(400);
      expect((await json(res)).error.code).toBe("BAD_REQUEST");
    },
  );

  it("maps database failures to 502 without leaking details", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/routes": () =>
        Response.json({ message: "relation secret_table missing", code: "42P01" }, { status: 400 }),
    });
    const res = await get(createApp({ fetch: fetchImpl }), "/api/v1/routes");
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret_table");
  });
});

describe("route detail, stops and live vehicles", () => {
  it("404s when the route is not public", async () => {
    const { fetchImpl } = fakeSupabase({
      "/rest/v1/routes": () =>
        new Response("null", { headers: { "content-type": "application/json" } }),
      "/rest/v1/route_directions": () => [],
    });
    const res = await get(createApp({ fetch: fetchImpl }), `/api/v1/routes/${ROUTE}`);
    expect(res.status).toBe(404);
  });

  it("rejects a malformed id before touching the database", async () => {
    const { fetchImpl, calls } = fakeSupabase({});
    const res = await get(createApp({ fetch: fetchImpl }), "/api/v1/routes/not-a-uuid");
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("labels live vehicles ONLINE / STALE / OFFLINE from recorded_at only", async () => {
    const now = new Date("2026-01-01T00:10:00Z");
    const vehicle = (id: string, ageSeconds: number) => ({
      vehicle_id: id,
      public_label: "Bus",
      route_id: ROUTE,
      direction_id: OPERATOR,
      trip_id: USER,
      latitude: 13.70012,
      longitude: 100.50012,
      heading_deg: null,
      speed_mps: null,
      recorded_at: new Date(now.getTime() - ageSeconds * 1000).toISOString(),
      is_demo: true,
    });
    const { fetchImpl, calls } = fakeSupabase({
      "/rest/v1/public_live_vehicles": () => [
        vehicle("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", 10),
        vehicle("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", 120),
        vehicle("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", 4000),
      ],
    });
    const res = await get(
      createApp({ fetch: fetchImpl, now: () => now }),
      `/api/v1/routes/${ROUTE}/vehicles/live`,
    );
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.vehicles.map((v: { freshness: string }) => v.freshness)).toEqual([
      "ONLINE",
      "STALE",
      "OFFLINE",
    ]);
    expect(body.vehicles[0].latitude).toBe(13.70012); // passed through untouched
    expect(calls[0]!.url.searchParams.get("route_id")).toBe(`eq.${ROUTE}`);
  });
});

describe("GET /api/v1/me", () => {
  it("requires a bearer token", async () => {
    const res = await get(createApp(), "/api/v1/me");
    expect(res.status).toBe(401);
    expect((await json(res)).error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects a token Supabase Auth does not accept", async () => {
    const { fetchImpl } = fakeSupabase({
      "/auth/v1/user": () => Response.json({ msg: "invalid JWT" }, { status: 401 }),
    });
    const res = await get(createApp({ fetch: fetchImpl }), "/api/v1/me", {
      Authorization: "Bearer forged",
    });
    expect(res.status).toBe(401);
  });

  it("reads identity through the caller's own token so RLS applies", async () => {
    const { fetchImpl, calls } = fakeSupabase({
      "/auth/v1/user": () => ({ id: USER, aud: "authenticated", email: "x@test.invalid" }),
      "/rest/v1/profiles": () =>
        new Response(JSON.stringify({ display_name: "Somchai" }), {
          headers: { "content-type": "application/json" },
        }),
      "/rest/v1/platform_admins": () =>
        new Response("null", { headers: { "content-type": "application/json" } }),
      "/rest/v1/operator_members": () => [
        {
          operator_id: OPERATOR,
          role: "OWNER",
          status: "ACTIVE",
          operator: {
            id: OPERATOR,
            slug: "op",
            display_name: "Op",
            status: "PENDING",
            is_demo: false,
          },
        },
      ],
    });
    const res = await get(createApp({ fetch: fetchImpl }), "/api/v1/me", {
      Authorization: "Bearer good-token",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await json(res);
    expect(body.user).toEqual({ id: USER, display_name: "Somchai" });
    expect(body.is_platform_admin).toBe(false);
    expect(body.memberships[0].role).toBe("OWNER");

    const restCalls = calls.filter((call) => call.url.pathname.startsWith("/rest/"));
    expect(restCalls).toHaveLength(3);
    for (const call of restCalls) {
      expect(call.headers.get("authorization")).toBe("Bearer good-token");
    }
    // Membership is looked up for the verified user id, not anything client-supplied.
    const members = restCalls.find((call) => call.url.pathname.endsWith("operator_members"))!;
    expect(members.url.searchParams.get("user_id")).toBe(`eq.${USER}`);
  });
});
