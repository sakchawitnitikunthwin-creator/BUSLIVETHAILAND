import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ids, loadFixtures } from "./helpers/fixtures";
import { closePool, DENIED, withSession } from "./helpers/session";

beforeAll(loadFixtures);
afterAll(closePool);

const u = ids.users;

describe("operator roles", () => {
  it("VIEWER is read-only", () =>
    withSession(async (s) => {
      await s.asUser(u.viewerA);
      expect(
        await s.expectError(
          "insert into public.vehicles (operator_id, fleet_number) values ($1, 'V-9')",
          [ids.opA],
        ),
      ).toBe(DENIED);
      const upd = await s.query("update public.vehicles set public_label = 'x' where id = $1", [
        ids.a.vehicle,
      ]);
      expect(upd.rowCount).toBe(0);
      const priv = await s.query("select * from public.operator_private_details");
      expect(priv.rows).toEqual([]);
      const audit = await s.query("select * from public.audit_logs");
      expect(audit.rows).toEqual([]);
    }));

  it("DISPATCHER manages vehicles and trips but not routes, devices or members", () =>
    withSession(async (s) => {
      await s.asUser(u.dispatcherA);
      const v = await s.query(
        "insert into public.vehicles (operator_id, fleet_number) values ($1, 'D-1') returning id",
        [ids.opA],
      );
      expect(v.rowCount).toBe(1);
      const t = await s.query(
        `insert into public.trips (operator_id, vehicle_id, direction_id)
         values ($1, $2, $3) returning status`,
        [ids.opA, v.rows[0].id, ids.a.publishedDirection],
      );
      expect(t.rows[0].status).toBe("SCHEDULED");
      expect(
        await s.expectError(
          "insert into public.routes (operator_id, code, name) values ($1, 'D', 'd')",
          [ids.opA],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          `insert into public.gps_devices (operator_id, device_type, label)
           values ($1, 'DRIVER_PHONE', 'd')`,
          [ids.opA],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          `insert into public.operator_members (operator_id, user_id, role, status)
           values ($1, $2, 'VIEWER', 'ACTIVE')`,
          [ids.opA, u.outsider],
        ),
      ).toBe(DENIED);
    }));

  it("OWNER can create a DRAFT route with a direction and stops", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const r = await s.query(
        `insert into public.routes (operator_id, code, name) values ($1, 'NEW', 'new')
         returning id, status`,
        [ids.opA],
      );
      expect(r.rows[0].status).toBe("DRAFT");
      const d = await s.query(
        `insert into public.route_directions (route_id, operator_id, direction_type, name)
         values ($1, $2, 'OUTBOUND', 'out') returning id`,
        [r.rows[0].id, ids.opA],
      );
      const stop = await s.query(
        `insert into public.stops (operator_id, name, latitude, longitude)
         values ($1, 'new stop', 13.8, 100.6) returning id`,
        [ids.opA],
      );
      const rs = await s.query(
        `insert into public.route_stops (direction_id, stop_id, operator_id, sequence)
         values ($1, $2, $3, 1)`,
        [d.rows[0].id, stop.rows[0].id, ids.opA],
      );
      expect(rs.rowCount).toBe(1);
    }));

  it("members of a PENDING operator cannot create operational data", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerP);
      expect(
        await s.expectError(
          "insert into public.routes (operator_id, code, name) values ($1, 'P', 'p')",
          [ids.opP],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          "insert into public.vehicles (operator_id, fleet_number) values ($1, 'P-1')",
          [ids.opP],
        ),
      ).toBe(DENIED);
      // ...but they can still read and edit their own profile while waiting for review.
      const upd = await s.query("update public.operators set description = 'hi' where id = $1", [
        ids.opP,
      ]);
      expect(upd.rowCount).toBe(1);
    }));
});

describe("privilege escalation is blocked", () => {
  it("nobody can make themselves a platform admin", () =>
    withSession(async (s) => {
      for (const actor of [u.outsider, u.ownerA]) {
        await s.asUser(actor);
        expect(
          await s.expectError("insert into public.platform_admins (user_id) values ($1)", [actor]),
        ).toBe(DENIED);
      }
      await s.asUser(u.platformAdmin);
      // Even an existing admin cannot grant admin from the browser; it is a server-side action.
      expect(
        await s.expectError("insert into public.platform_admins (user_id) values ($1)", [
          u.outsider,
        ]),
      ).toBe(DENIED);
    }));

  it("non-owners cannot change roles, including their own", () =>
    withSession(async (s) => {
      for (const actor of [u.viewerA, u.dispatcherA, u.adminA]) {
        await s.asUser(actor);
        const upd = await s.query(
          "update public.operator_members set role = 'OWNER' where user_id = $1",
          [actor],
        );
        expect(upd.rowCount).toBe(0);
      }
    }));

  it("an operator owner cannot approve their own operator", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerP);
      expect(
        await s.expectError("update public.operators set status = 'APPROVED' where id = $1", [
          ids.opP,
        ]),
      ).toBe(DENIED);
      await s.asUser(u.ownerA);
      expect(
        await s.expectError("update public.operators set is_demo = true where id = $1", [ids.opA]),
      ).toBe(DENIED);
    }));

  it("an operator cannot publish a route without platform approval", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectError("update public.routes set status = 'PUBLISHED' where id = $1", [
          ids.a.draftRoute,
        ]),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          `insert into public.routes (operator_id, code, name, status)
           values ($1, 'PUB', 'pub', 'PUBLISHED')`,
          [ids.opA],
        ),
      ).toBe(DENIED);
    }));

  it("an operator cannot alter directions or stops of an already PUBLISHED route", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const d = await s.query("update public.route_directions set name = 'x' where id = $1", [
        ids.a.publishedDirection,
      ]);
      expect(d.rowCount).toBe(0);
      const stop = await s.query("update public.stops set latitude = 14 where id = $1", [
        ids.a.publicStop,
      ]);
      expect(stop.rowCount).toBe(0);
      const rs = await s.query("delete from public.route_stops where direction_id = $1", [
        ids.a.publishedDirection,
      ]);
      expect(rs.rowCount).toBe(0);
      // Draft data stays editable.
      const draft = await s.query("update public.stops set latitude = 14 where id = $1", [
        ids.a.draftStop,
      ]);
      expect(draft.rowCount).toBe(1);
    }));

  it("an operator cannot forge review fields on a route application", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectError(
          "update public.route_applications set review_note = 'ok', reviewer_id = $2 where id = $1",
          [ids.a.application, u.ownerA],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          "update public.route_applications set status = 'APPROVED' where id = $1",
          [ids.a.application],
        ),
      ).toBe(DENIED);
      const submit = await s.query(
        `update public.route_applications set status = 'SUBMITTED' where id = $1
         returning submitted_at`,
        [ids.a.application],
      );
      expect(submit.rows[0].submitted_at).not.toBeNull();
      // Once submitted it is locked for the operator.
      const edit = await s.query(
        "update public.route_applications set route_name = 'changed' where id = $1",
        [ids.a.application],
      );
      expect(edit.rowCount).toBe(0);
    }));

  it("authenticated users cannot write positions or audit logs", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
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
          "update public.vehicle_latest_positions set latitude = 0 where vehicle_id = $1",
          [ids.a.vehicle],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          "insert into public.audit_logs (action, entity_type) values ('x', 'y')",
        ),
      ).toBe(DENIED);
      expect(await s.expectError("delete from public.audit_logs")).toBe(DENIED);
    }));
});

describe("platform admin", () => {
  it("can review everything and approve an operator, which is audited", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      const ops = await s.query("select id from public.operators");
      expect(ops.rows.map((r) => r.id)).toContain(ids.opP);
      const priv = await s.query(
        "select contact_email from public.operator_private_details where operator_id = $1",
        [ids.opP],
      );
      expect(priv.rows).toHaveLength(1);

      const upd = await s.query(
        `update public.operators set status = 'APPROVED' where id = $1
         returning status_changed_by, status_changed_at`,
        [ids.opP],
      );
      expect(upd.rows[0].status_changed_by).toBe(u.platformAdmin);
      expect(upd.rows[0].status_changed_at).not.toBeNull();

      const audit = await s.query(
        `select actor_user_id, metadata from public.audit_logs
         where action = 'operator.status_changed' and entity_id = $1`,
        [ids.opP],
      );
      expect(audit.rows).toEqual([
        { actor_user_id: u.platformAdmin, metadata: { from: "PENDING", to: "APPROVED" } },
      ]);
    }));

  it("can publish a route; passengers then see it", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      const upd = await s.query(
        "update public.routes set status = 'PUBLISHED' where id = $1 returning published_at",
        [ids.a.draftRoute],
      );
      expect(upd.rows[0].published_at).not.toBeNull();
      await s.asAnon();
      const seen = await s.query("select id from public.routes where id = $1", [ids.a.draftRoute]);
      expect(seen.rows).toHaveLength(1);
    }));

  it("membership changes are audited and visible to the tenant's owner only", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      await s.query(
        "update public.operator_members set role = 'DISPATCHER' where operator_id = $1 and user_id = $2",
        [ids.opA, u.viewerA],
      );
      const mine = await s.query(
        "select action from public.audit_logs where action = 'operator_member.changed'",
      );
      expect(mine.rows).toHaveLength(1);
      await s.asUser(u.ownerB);
      const theirs = await s.query(
        "select action from public.audit_logs where action = 'operator_member.changed'",
      );
      expect(theirs.rows).toEqual([]);
    }));
});

describe("profiles", () => {
  it("are created automatically and readable only by their owner", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      const { rows } = await s.query("select id, display_name from public.profiles");
      expect(rows).toEqual([{ id: u.ownerA, display_name: "ownerA" }]);
      const other = await s.query("update public.profiles set display_name = 'x' where id = $1", [
        u.ownerB,
      ]);
      expect(other.rowCount).toBe(0);
    }));
});
