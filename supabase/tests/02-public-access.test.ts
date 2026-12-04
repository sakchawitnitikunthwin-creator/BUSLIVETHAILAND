import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ids, loadFixtures } from "./helpers/fixtures";
import { closePool, DENIED, withSession } from "./helpers/session";

beforeAll(loadFixtures);
afterAll(closePool);

describe("anonymous passenger", () => {
  it("sees only PUBLISHED routes of APPROVED operators", () =>
    withSession(async (s) => {
      await s.asAnon();
      const { rows } = await s.query("select id from public.routes order by id");
      expect(rows.map((r) => r.id).sort()).toEqual([ids.demoRoute, ids.a.publishedRoute].sort());
    }));

  it("sees only APPROVED operators, and no private columns exist on that table", () =>
    withSession(async (s) => {
      await s.asAnon();
      const { rows, fields } = await s.query("select * from public.operators");
      expect(rows.map((r) => r.id).sort()).toEqual([ids.demoOperator, ids.opA, ids.opB].sort());
      const columns = fields.map((f) => f.name);
      for (const secret of ["legal_name", "contact_email", "contact_phone", "address"]) {
        expect(columns).not.toContain(secret);
      }
    }));

  it("sees directions and stops of published routes only", () =>
    withSession(async (s) => {
      await s.asAnon();
      const directions = await s.query("select id from public.route_directions");
      expect(directions.rows.map((r) => r.id).sort()).toEqual(
        [ids.demoDirection, ids.a.publishedDirection].sort(),
      );
      const stops = await s.query("select id from public.stops where operator_id = $1", [ids.opA]);
      expect(stops.rows.map((r) => r.id)).toEqual([ids.a.publicStop]);
      const bStops = await s.query("select id from public.stops where operator_id = $1", [ids.opB]);
      expect(bStops.rows).toEqual([]);
    }));

  it("a published route disappears when its operator is suspended", () =>
    withSession(async (s) => {
      await s.asSuperuser();
      await s.query("update public.operators set status = 'SUSPENDED' where id = $1", [ids.opA]);
      await s.asAnon();
      const routes = await s.query("select id from public.routes where operator_id = $1", [
        ids.opA,
      ]);
      expect(routes.rows).toEqual([]);
      const stops = await s.query("select id from public.stops where operator_id = $1", [ids.opA]);
      expect(stops.rows).toEqual([]);
      const live = await s.query("select vehicle_id from public.public_live_vehicles");
      expect(live.rows).toEqual([]);
    }));

  it.each([
    "profiles",
    "platform_admins",
    "operator_private_details",
    "operator_members",
    "route_applications",
    "vehicles",
    "gps_devices",
    "gps_device_credentials",
    "trips",
    "vehicle_positions",
    "vehicle_latest_positions",
    "audit_logs",
  ])("cannot read private table %s", (table) =>
    withSession(async (s) => {
      await s.asAnon();
      expect(await s.expectError(`select * from public.${table} limit 1`)).toBe(DENIED);
    }),
  );

  it("cannot write anything, including GPS positions", () =>
    withSession(async (s) => {
      await s.asAnon();
      expect(
        await s.expectError(
          `insert into public.vehicle_positions
             (operator_id, vehicle_id, latitude, longitude, recorded_at, source)
           values ($1, $2, 13.7, 100.5, now(), 'DRIVER_PHONE')`,
          [ids.opA, ids.a.vehicle],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          `insert into public.routes (operator_id, code, name) values ($1, 'H', 'hack')`,
          [ids.opA],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError("update public.routes set name = 'hacked' where id = $1", [
          ids.a.publishedRoute,
        ]),
      ).toBe(DENIED);
      expect(await s.expectError("delete from public.stops")).toBe(DENIED);
    }));
});

describe("public_live_vehicles", () => {
  it("exposes only a limited column set, with coordinates rounded and demo flagged", () =>
    withSession(async (s) => {
      await s.asAnon();
      const { rows, fields } = await s.query("select * from public.public_live_vehicles");
      // Tenant B's active trip is on a DRAFT route, so only tenant A's vehicle is public.
      expect(rows).toHaveLength(1);
      expect(fields.map((f) => f.name).sort()).toEqual(
        [
          "direction_id",
          "heading_deg",
          "is_demo",
          "latitude",
          "longitude",
          "public_label",
          "recorded_at",
          "route_id",
          "speed_mps",
          "trip_id",
          "vehicle_id",
        ].sort(),
      );
      expect(rows[0].vehicle_id).toBe(ids.a.vehicle);
      expect(rows[0].public_label).toBe("Bus A1");
      expect(rows[0].latitude).toBe(13.70012);
      expect(rows[0].longitude).toBe(100.50012);
      expect(rows[0].is_demo).toBe(true); // source = SIMULATED
    }));

  const hidingChanges: [string, string, string][] = [
    [
      "operator disables public tracking",
      "update public.operators set public_tracking_enabled = false where id = $1",
      ids.opA,
    ],
    [
      "trip opts out of public tracking",
      "update public.trips set public_tracking = false where id = $1",
      ids.a.trip,
    ],
    [
      "trip is completed",
      "update public.trips set status = 'COMPLETED', actual_end_at = now() where id = $1",
      ids.a.trip,
    ],
    [
      "route is unpublished",
      "update public.routes set status = 'SUSPENDED' where id = $1",
      ids.a.publishedRoute,
    ],
    [
      "latest position belongs to no trip",
      "update public.vehicle_latest_positions set trip_id = null where vehicle_id = $1",
      ids.a.vehicle,
    ],
  ];
  it.each(hidingChanges)("hides the vehicle when %s", (_name, sql, id) =>
    withSession(async (s) => {
      await s.asSuperuser();
      await s.query(sql, [id]);
      await s.asAnon();
      const { rows } = await s.query("select vehicle_id from public.public_live_vehicles");
      expect(rows).toEqual([]);
    }),
  );
});
