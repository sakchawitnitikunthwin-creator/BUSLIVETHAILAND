import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ids, loadFixtures } from "./helpers/fixtures";
import { closePool, DENIED, FK_VIOLATION, withSession } from "./helpers/session";

beforeAll(loadFixtures);
afterAll(closePool);

const u = ids.users;

/** Tables where every row carries operator_id and tenant B has at least one private row. */
const tenantTables = [
  "operator_private_details",
  "operator_members",
  "route_directions",
  "stops",
  "route_stops",
  "route_applications",
  "vehicles",
  "gps_devices",
  "trips",
  "vehicle_positions",
  "vehicle_latest_positions",
  "audit_logs",
] as const;

describe("cross-tenant isolation: Tenant A can never read Tenant B's private rows", () => {
  for (const actor of ["ownerA", "adminA", "dispatcherA", "viewerA", "outsider"] as const) {
    it.each(tenantTables)(`${actor} reads zero rows of tenant B from %s`, (table) =>
      withSession(async (s) => {
        await s.asSuperuser();
        const exists = await s.query(
          `select count(*)::int as n from public.${table} where operator_id = $1`,
          [ids.opB],
        );
        expect(exists.rows[0].n).toBeGreaterThan(0); // the test is meaningful
        await s.asUser(u[actor]);
        const seen = await s.query(
          `select count(*)::int as n from public.${table} where operator_id = $1`,
          [ids.opB],
        );
        expect(seen.rows[0].n).toBe(0);
      }),
    );
  }

  it("ownerA cannot see tenant B's DRAFT route, but ownerB can", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const a = await s.query("select id from public.routes where id = $1", [ids.b.draftRoute]);
      expect(a.rows).toEqual([]);
      await s.asUser(u.ownerB);
      const b = await s.query("select id from public.routes where id = $1", [ids.b.draftRoute]);
      expect(b.rows).toHaveLength(1);
    }));

  it("members do see their own tenant's rows (policies are not simply deny-all)", () =>
    withSession(async (s) => {
      await s.asUser(u.viewerA);
      for (const table of ["vehicles", "gps_devices", "trips", "vehicle_positions", "stops"]) {
        const { rows } = await s.query(
          `select count(*)::int as n from public.${table} where operator_id = $1`,
          [ids.opA],
        );
        expect(rows[0].n, table).toBeGreaterThan(0);
      }
    }));

  it("an INVITED (not yet ACTIVE) member gets no tenant access", () =>
    withSession(async (s) => {
      await s.asUser(u.invitedA);
      const vehicles = await s.query("select id from public.vehicles");
      expect(vehicles.rows).toEqual([]);
      const own = await s.query("select role, status from public.operator_members");
      expect(own.rows).toEqual([{ role: "ADMIN", status: "INVITED" }]); // only their own row
    }));

  it("nobody can read device credentials through a browser role", () =>
    withSession(async (s) => {
      for (const actor of [u.ownerA, u.platformAdmin]) {
        await s.asUser(actor);
        expect(await s.expectError("select * from public.gps_device_credentials")).toBe(DENIED);
      }
    }));
});

describe("cross-tenant isolation: Tenant A can never mutate Tenant B's rows", () => {
  const targets: [string, string][] = [
    ["routes", ids.b.draftRoute],
    ["route_directions", ids.b.draftDirection],
    ["stops", ids.b.stop],
    ["vehicles", ids.b.vehicle],
    ["gps_devices", ids.b.device],
    ["trips", ids.b.trip],
    ["route_applications", ids.b.application],
  ];

  it.each(targets)("ownerA UPDATE/DELETE on tenant B %s affects zero rows", (table, id) =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const upd = await s.query(`update public.${table} set updated_at = now() where id = $1`, [
        id,
      ]);
      expect(upd.rowCount).toBe(0);
      const del = await s.query(`delete from public.${table} where id = $1`, [id]);
      expect(del.rowCount).toBe(0);
      await s.asSuperuser();
      const still = await s.query(`select 1 from public.${table} where id = $1`, [id]);
      expect(still.rowCount).toBe(1);
    }),
  );

  it("ownerA cannot update tenant B's operator profile, private details or members", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const op = await s.query("update public.operators set display_name = 'x' where id = $1", [
        ids.opB,
      ]);
      expect(op.rowCount).toBe(0);
      const priv = await s.query(
        "update public.operator_private_details set legal_name = 'x' where operator_id = $1",
        [ids.opB],
      );
      expect(priv.rowCount).toBe(0);
      const members = await s.query(
        "update public.operator_members set role = 'VIEWER' where operator_id = $1",
        [ids.opB],
      );
      expect(members.rowCount).toBe(0);
    }));

  it("a client-supplied operator_id is not trusted on INSERT", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectError(
          "insert into public.vehicles (operator_id, fleet_number) values ($1, 'X-1')",
          [ids.opB],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          "insert into public.routes (operator_id, code, name) values ($1, 'X', 'x')",
          [ids.opB],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          `insert into public.stops (operator_id, name, latitude, longitude)
           values ($1, 'x', 13.7, 100.5)`,
          [ids.opB],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          `insert into public.route_applications (operator_id, submitted_by, route_code, route_name)
           values ($1, $2, 'X', 'x')`,
          [ids.opB, u.ownerA],
        ),
      ).toBe(DENIED);
    }));

  it("ownerA cannot join tenant B by inserting their own membership", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectError(
          `insert into public.operator_members (operator_id, user_id, role, status)
           values ($1, $2, 'OWNER', 'ACTIVE')`,
          [ids.opB, u.ownerA],
        ),
      ).toBe(DENIED);
    }));

  it("composite foreign keys stop a row from pointing at another tenant's parent", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      // own operator_id (passes RLS) + tenant B's route => rejected by the FK
      expect(
        await s.expectError(
          `insert into public.route_directions (route_id, operator_id, direction_type, name)
           values ($1, $2, 'INBOUND', 'x')`,
          [ids.b.draftRoute, ids.opA],
        ),
      ).not.toBe("unknown");
      await s.asSuperuser();
      expect(
        await s.expectError(
          `insert into public.route_directions (route_id, operator_id, direction_type, name)
           values ($1, $2, 'INBOUND', 'x')`,
          [ids.b.draftRoute, ids.opA],
        ),
      ).toBe(FK_VIOLATION);
      expect(
        await s.expectError(
          `insert into public.trips (operator_id, vehicle_id, direction_id)
           values ($1, $2, $3)`,
          [ids.opA, ids.b.vehicle, ids.a.draftDirection],
        ),
      ).toBe(FK_VIOLATION);
      expect(
        await s.expectError(
          `insert into public.route_stops (direction_id, stop_id, operator_id, sequence)
           values ($1, $2, $3, 9)`,
          [ids.a.draftDirection, ids.b.stop, ids.opA],
        ),
      ).toBe(FK_VIOLATION);
    }));

  it("operator_id is immutable, even for the service role", () =>
    withSession(async (s) => {
      await s.asServiceRole();
      expect(
        await s.expectError("update public.vehicles set operator_id = $1 where id = $2", [
          ids.opB,
          ids.a.vehicle,
        ]),
      ).toBe(DENIED);
    }));

  it("a driver sees only their own trip and cannot change it directly", () =>
    withSession(async (s) => {
      await s.asUser(u.driverA);
      const trips = await s.query("select id from public.trips");
      expect(trips.rows.map((r) => r.id)).toEqual([ids.a.trip]);
      const upd = await s.query("update public.trips set status = 'COMPLETED' where id = $1", [
        ids.a.trip,
      ]);
      expect(upd.rowCount).toBe(0);
      const vehicles = await s.query("select id from public.vehicles");
      expect(vehicles.rows).toEqual([]);
    }));
});
