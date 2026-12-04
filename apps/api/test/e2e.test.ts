import {
  DirectionStopsResponse,
  LiveVehiclesResponse,
  RouteDetailResponse,
  RouteListResponse,
} from "@blt/shared";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

/**
 * Opt-in end-to-end checks: the real Worker app (in-process) against a real Supabase
 * project, read-only, as an anonymous passenger.
 *
 *   E2E_SUPABASE_URL=https://<ref>.supabase.co E2E_SUPABASE_ANON_KEY=<publishable key> \
 *     pnpm --filter @blt/api test
 *
 * Skipped when the variables are not set (e.g. in CI).
 */
const url = process.env.E2E_SUPABASE_URL;
const key = process.env.E2E_SUPABASE_ANON_KEY;
const env = { SUPABASE_URL: url, SUPABASE_ANON_KEY: key, ALLOWED_ORIGINS: "http://localhost:3000" };

describe.skipIf(!url || !key)("e2e against a real Supabase project (anonymous, read-only)", () => {
  const app = createApp();
  const get = (path: string, headers?: Record<string, string>) =>
    app.request(path, { headers }, env);

  it("lists only published routes and every response passes the public schema", async () => {
    const res = await get("/api/v1/routes?limit=50");
    expect(res.status).toBe(200);
    const body = RouteListResponse.parse(await res.json());
    console.info(
      `[e2e] ${body.routes.length} published route(s):`,
      body.routes.map((r) => r.code),
    );

    for (const route of body.routes.slice(0, 3)) {
      const detailRes = await get(`/api/v1/routes/${route.id}`);
      expect(detailRes.status).toBe(200);
      const detail = RouteDetailResponse.parse(await detailRes.json());
      for (const direction of detail.directions) {
        const stopsRes = await get(`/api/v1/directions/${direction.id}/stops`);
        expect(stopsRes.status).toBe(200);
        const stops = DirectionStopsResponse.parse(await stopsRes.json()).stops;
        expect(stops.map((s) => s.sequence)).toEqual(
          [...stops.map((s) => s.sequence)].sort((a, b) => a - b),
        );
      }
      const liveRes = await get(`/api/v1/routes/${route.id}/vehicles/live`);
      expect(liveRes.status).toBe(200);
      LiveVehiclesResponse.parse(await liveRes.json());
    }
  });

  it("search and province filter are accepted by the real PostgREST", async () => {
    for (const qs of [
      "q=DEMO",
      "q=%E0%B8%AA%E0%B8%B2%E0%B8%98%E0%B8%B4%E0%B8%95",
      "province=TH-10",
      "q=zzzz-no-such-route",
    ]) {
      const res = await get(`/api/v1/routes?${qs}`);
      expect(res.status, qs).toBe(200);
      RouteListResponse.parse(await res.json());
    }
    const none = await get("/api/v1/routes?q=zzzz-no-such-route");
    expect(RouteListResponse.parse(await none.json()).routes).toEqual([]);
  });

  it("unknown ids are 404, not errors", async () => {
    const missing = "99999999-9999-4999-8999-999999999999";
    expect((await get(`/api/v1/routes/${missing}`)).status).toBe(404);
    expect((await get(`/api/v1/directions/${missing}/stops`)).status).toBe(404);
  });

  it("/me rejects a missing or forged token via the real Supabase Auth", async () => {
    expect((await get("/api/v1/me")).status).toBe(401);
    expect((await get("/api/v1/me", { Authorization: "Bearer not-a-real-token" })).status).toBe(
      401,
    );
  });
});
