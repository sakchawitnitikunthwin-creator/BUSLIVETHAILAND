import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ids, loadFixtures } from "./helpers/fixtures";
import { closePool, DENIED, withSession, type Session } from "./helpers/session";

beforeAll(loadFixtures);
afterAll(closePool);

const u = ids.users;

/** Adds a second stop to opA's draft direction so the draft route becomes publishable. */
async function makeDraftReady(s: Session): Promise<string> {
  await s.asUser(u.ownerA);
  const stop = await s.query<{ id: string }>(
    `insert into public.stops (operator_id, name, latitude, longitude)
     values ($1, 'Second stop', 13.75, 100.55) returning id`,
    [ids.opA],
  );
  await s.query("select public.set_direction_stops($1, $2)", [
    ids.a.draftDirection,
    [ids.a.draftStop, stop.rows[0].id],
  ]);
  return stop.rows[0].id;
}

describe("stops and stop sequences", () => {
  it("rejects coordinates outside Thailand", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      for (const [lat, lng] of [
        [0, 0],
        [48.85, 2.35],
        [13.7, 140],
      ]) {
        expect(
          await s.expectError(
            "insert into public.stops (operator_id, name, latitude, longitude) values ($1, 'x', $2, $3)",
            [ids.opA, lat, lng],
          ),
        ).toBe("23514");
      }
    }));

  it("replaces a draft direction's stop list atomically and in order", () =>
    withSession(async (s) => {
      const second = await makeDraftReady(s);
      const rows = await s.query(
        "select stop_id, sequence from public.route_stops where direction_id = $1 order by sequence",
        [ids.a.draftDirection],
      );
      expect(rows.rows).toEqual([
        { stop_id: ids.a.draftStop, sequence: 1 },
        { stop_id: second, sequence: 2 },
      ]);
      // Reverse it.
      await s.query("select public.set_direction_stops($1, $2)", [
        ids.a.draftDirection,
        [second, ids.a.draftStop],
      ]);
      const reversed = await s.query(
        "select stop_id from public.route_stops where direction_id = $1 order by sequence",
        [ids.a.draftDirection],
      );
      expect(reversed.rows.map((r) => r.stop_id)).toEqual([second, ids.a.draftStop]);
    }));

  it("refuses another tenant's stops, repeated neighbours and published directions", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const set = "select public.set_direction_stops($1, $2)";
      expect(
        await s.expectMessage(set, [ids.a.draftDirection, [ids.a.draftStop, ids.b.stop]]),
      ).toBe("BLT:stop_not_found");
      expect(
        await s.expectMessage(set, [ids.a.draftDirection, [ids.a.draftStop, ids.a.draftStop]]),
      ).toBe("BLT:duplicate_stop");
      expect(await s.expectMessage(set, [ids.a.publishedDirection, [ids.a.draftStop]])).toBe(
        "BLT:route_not_draft",
      );
    }));

  it("is invisible to other tenants and to roles that cannot manage routes", () =>
    withSession(async (s) => {
      const set = "select public.set_direction_stops($1, $2)";
      for (const user of [u.ownerB, u.dispatcherA, u.viewerA, u.outsider]) {
        await s.asUser(user);
        expect(await s.expectMessage(set, [ids.a.draftDirection, [ids.a.draftStop]])).toBe(
          "BLT:not_found",
        );
      }
      await s.asAnon();
      expect(await s.expectError(set, [ids.a.draftDirection, [ids.a.draftStop]])).toBe(DENIED);
    }));
});

describe("route publication", () => {
  it("cannot be requested until every direction has at least two stops", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectMessage("select public.request_route_publication($1)", [ids.a.draftRoute]),
      ).toBe("BLT:route_not_ready");
    }));

  it("request -> admin publish makes the route public; the operator cannot publish itself", () =>
    withSession(async (s) => {
      await makeDraftReady(s);
      expect(
        await s.expectError("update public.routes set status = 'PUBLISHED' where id = $1", [
          ids.a.draftRoute,
        ]),
      ).toBe(DENIED);
      expect(
        await s.expectError("update public.routes set publish_requested_at = now() where id = $1", [
          ids.a.draftRoute,
        ]),
      ).toBe(DENIED);
      expect(
        await s.expectMessage("select public.decide_route_publication($1, 'PUBLISH')", [
          ids.a.draftRoute,
        ]),
      ).toBe("BLT:forbidden");

      await s.query("select public.request_route_publication($1)", [ids.a.draftRoute]);
      await s.asAnon();
      expect(
        (await s.query("select 1 from public.routes where id = $1", [ids.a.draftRoute])).rowCount,
      ).toBe(0);

      await s.asUser(u.platformAdmin);
      const decided = await s.query(
        "select public.decide_route_publication($1, 'PUBLISH') as status",
        [ids.a.draftRoute],
      );
      expect(decided.rows[0].status).toBe("PUBLISHED");

      await s.asAnon();
      const visible = await s.query("select status from public.routes where id = $1", [
        ids.a.draftRoute,
      ]);
      expect(visible.rows[0].status).toBe("PUBLISHED");
      const stops = await s.query("select 1 from public.route_stops where direction_id = $1", [
        ids.a.draftDirection,
      ]);
      expect(stops.rowCount).toBe(2);
    }));

  it("an admin cannot publish a route nobody asked to publish, or one that is not ready", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      expect(
        await s.expectMessage("select public.decide_route_publication($1, 'PUBLISH')", [
          ids.a.draftRoute,
        ]),
      ).toBe("BLT:invalid_transition");
      // Force a request onto a route that is not ready (as the platform could by mistake).
      await s.asSuperuser();
      await s.query("update public.routes set publish_requested_at = now() where id = $1", [
        ids.a.draftRoute,
      ]);
      await s.asUser(u.platformAdmin);
      expect(
        await s.expectMessage("select public.decide_route_publication($1, 'PUBLISH')", [
          ids.a.draftRoute,
        ]),
      ).toBe("BLT:route_not_ready");
    }));

  it("returning a request needs a note the operator can read", () =>
    withSession(async (s) => {
      await makeDraftReady(s);
      await s.query("select public.request_route_publication($1)", [ids.a.draftRoute]);
      await s.asUser(u.platformAdmin);
      const decide = "select public.decide_route_publication($1, $2, $3)";
      expect(await s.expectMessage(decide, [ids.a.draftRoute, "RETURN", null])).toBe(
        "BLT:note_required",
      );
      await s.query(decide, [ids.a.draftRoute, "RETURN", "stop names unclear"]);
      await s.asUser(u.ownerA);
      const route = await s.query(
        "select status, publish_requested_at, publication_note from public.routes where id = $1",
        [ids.a.draftRoute],
      );
      expect(route.rows[0]).toEqual({
        status: "DRAFT",
        publish_requested_at: null,
        publication_note: "stop names unclear",
      });
    }));

  it("a published route's passenger-facing fields and stops are frozen for the operator", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectMessage("update public.routes set name = 'Renamed' where id = $1", [
          ids.a.publishedRoute,
        ]),
      ).toBe("BLT:route_not_draft");
      const stop = await s.query("update public.stops set name = 'moved' where id = $1", [
        ids.a.publicStop,
      ]);
      expect(stop.rowCount).toBe(0);
    }));

  it("the operator can unpublish its own route, but not while a trip is active on it", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectMessage("select public.unpublish_route($1)", [ids.a.publishedRoute]),
      ).toBe("BLT:route_has_active_trips");
      await s.asUser(u.ownerB);
      expect(
        await s.expectMessage("select public.unpublish_route($1)", [ids.a.publishedRoute]),
      ).toBe("BLT:not_found");
      await s.asUser(u.ownerA);
      await s.query("update public.trips set status = 'COMPLETED' where id = $1", [ids.a.trip]);
      await s.query("select public.unpublish_route($1)", [ids.a.publishedRoute]);
      await s.asAnon();
      expect(
        (await s.query("select 1 from public.routes where id = $1", [ids.a.publishedRoute]))
          .rowCount,
      ).toBe(0);
    }));

  it("suspend hides a route and is admin-only", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      await s.query("select public.decide_route_publication($1, 'SUSPEND', 'complaints')", [
        ids.a.publishedRoute,
      ]);
      await s.asAnon();
      expect(
        (await s.query("select 1 from public.routes where id = $1", [ids.a.publishedRoute]))
          .rowCount,
      ).toBe(0);
      expect((await s.query("select 1 from public.public_live_vehicles")).rowCount).toBe(0);
    }));
});

describe("trip lifecycle", () => {
  const newTrip = (s: Session, direction: string = ids.a.publishedDirection) =>
    s.query<{ id: string; status: string; created_by: string }>(
      `insert into public.trips (operator_id, vehicle_id, direction_id)
       values ($1, $2, $3) returning id, status, created_by`,
      [ids.opA, ids.a.vehicle, direction],
    );

  it("starts as SCHEDULED, records who created it, and stamps start/end times itself", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      await s.query("update public.trips set status = 'COMPLETED' where id = $1", [ids.a.trip]);
      const trip = (await newTrip(s)).rows[0];
      expect(trip).toMatchObject({ status: "SCHEDULED", created_by: u.dispatcherA });

      const started = await s.query(
        "update public.trips set status = 'ACTIVE' where id = $1 returning actual_start_at, actual_end_at",
        [trip.id],
      );
      expect(started.rows[0].actual_start_at).not.toBeNull();
      expect(started.rows[0].actual_end_at).toBeNull();
      const done = await s.query(
        "update public.trips set status = 'COMPLETED' where id = $1 returning actual_end_at",
        [trip.id],
      );
      expect(done.rows[0].actual_end_at).not.toBeNull();
      expect(
        await s.expectMessage("update public.trips set status = 'ACTIVE' where id = $1", [trip.id]),
      ).toBe("BLT:invalid_transition");
    }));

  it("cannot be created already running, back-dated, or skipped to COMPLETED", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      expect(
        await s.expectMessage(
          `insert into public.trips (operator_id, vehicle_id, direction_id, status)
           values ($1, $2, $3, 'ACTIVE')`,
          [ids.opA, ids.a.vehicle, ids.a.publishedDirection],
        ),
      ).toBe("BLT:invalid_transition");
      const trip = (await newTrip(s)).rows[0];
      expect(
        await s.expectMessage("update public.trips set status = 'COMPLETED' where id = $1", [
          trip.id,
        ]),
      ).toBe("BLT:invalid_transition");
      expect(
        await s.expectError(
          "update public.trips set actual_start_at = now() - interval '1 day' where id = $1",
          [trip.id],
        ),
      ).toBe(DENIED);
    }));

  it("one vehicle cannot run two active trips", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      const trip = (await newTrip(s)).rows[0];
      // ids.a.trip is already ACTIVE on the same vehicle.
      expect(
        await s.expectError("update public.trips set status = 'ACTIVE' where id = $1", [trip.id]),
      ).toBe("23505");
    }));

  it("cannot start on a route that is not published, or with an inactive vehicle", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      await s.query("update public.trips set status = 'COMPLETED' where id = $1", [ids.a.trip]);
      const draft = (await newTrip(s, ids.a.draftDirection)).rows[0];
      expect(
        await s.expectMessage("update public.trips set status = 'ACTIVE' where id = $1", [
          draft.id,
        ]),
      ).toBe("BLT:route_not_published");

      await s.query("update public.vehicles set status = 'MAINTENANCE' where id = $1", [
        ids.a.vehicle,
      ]);
      expect(
        await s.expectMessage(
          "insert into public.trips (operator_id, vehicle_id, direction_id) values ($1, $2, $3)",
          [ids.opA, ids.a.vehicle, ids.a.publishedDirection],
        ),
      ).toBe("BLT:vehicle_not_active");
    }));

  it("a driver must be an active member of the same operator", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      const insert = `insert into public.trips (operator_id, vehicle_id, direction_id, driver_user_id)
                      values ($1, $2, $3, $4) returning id`;
      for (const outsider of [u.ownerB, u.invitedA, u.outsider]) {
        expect(
          await s.expectMessage(insert, [
            ids.opA,
            ids.a.vehicle,
            ids.a.publishedDirection,
            outsider,
          ]),
        ).toBe("BLT:driver_not_member");
      }
      const ok = await s.query(insert, [
        ids.opA,
        ids.a.vehicle,
        ids.a.publishedDirection,
        u.viewerA,
      ]);
      expect(ok.rowCount).toBe(1);
    }));

  it("cannot use another tenant's vehicle or direction", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      expect(
        await s.expectError(
          "insert into public.trips (operator_id, vehicle_id, direction_id) values ($1, $2, $3)",
          [ids.opA, ids.b.vehicle, ids.a.publishedDirection],
        ),
      ).not.toBe("unknown");
      expect(
        await s.expectError(
          "insert into public.trips (operator_id, vehicle_id, direction_id) values ($1, $2, $3)",
          [ids.opA, ids.a.vehicle, ids.b.draftDirection],
        ),
      ).not.toBe("unknown");
    }));
});

describe("devices", () => {
  it("tenants cannot fake device health", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectError("update public.gps_devices set last_seen_at = now() where id = $1", [
          ids.a.device,
        ]),
      ).toBe(DENIED);
      const assign = await s.query(
        "update public.gps_devices set vehicle_id = null where id = $1",
        [ids.a.device],
      );
      expect(assign.rowCount).toBe(1);
      // Cannot attach to another tenant's vehicle (composite FK).
      expect(
        await s.expectError("update public.gps_devices set vehicle_id = $2 where id = $1", [
          ids.a.device,
          ids.b.vehicle,
        ]),
      ).toBe("23503");
    }));
});
