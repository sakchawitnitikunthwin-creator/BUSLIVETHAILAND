import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ids, loadFixtures } from "./helpers/fixtures";
import { closePool, DENIED, withSession, type Session } from "./helpers/session";

beforeAll(loadFixtures);
afterAll(closePool);

const u = ids.users;

const register = (s: Session, name = "New Co") =>
  s.query<{ id: string }>(
    `select public.register_operator($1, 'New Legal Co', '0123456789012', 'Contact',
       'Contact@Test.Invalid', '0800000000') as id`,
    [name],
  );

describe("operator registration", () => {
  it("creates a PENDING operator, private details and an active OWNER membership", () =>
    withSession(async (s) => {
      await s.asUser(u.outsider);
      const id = (await register(s)).rows[0].id;
      const op = await s.query(
        "select status, created_by, slug from public.operators where id = $1",
        [id],
      );
      expect(op.rows[0]).toMatchObject({ status: "PENDING", created_by: u.outsider });
      expect(op.rows[0].slug).toMatch(/^op-[a-z0-9]{16}$/);
      const priv = await s.query(
        "select contact_email from public.operator_private_details where operator_id = $1",
        [id],
      );
      expect(priv.rows[0].contact_email).toBe("contact@test.invalid");
      const member = await s.query(
        "select role, status from public.operator_members where operator_id = $1 and user_id = $2",
        [id, u.outsider],
      );
      expect(member.rows[0]).toEqual({ role: "OWNER", status: "ACTIVE" });

      // Not visible to passengers or to other tenants while pending.
      await s.asAnon();
      expect((await s.query("select 1 from public.operators where id = $1", [id])).rowCount).toBe(
        0,
      );
      await s.asUser(u.ownerB);
      expect((await s.query("select 1 from public.operators where id = $1", [id])).rowCount).toBe(
        0,
      );
    }));

  it("is refused for anonymous callers and for invalid input", () =>
    withSession(async (s) => {
      await s.asAnon();
      expect(
        await s.expectError("select public.register_operator('x','y','1','c','c@d.e','1')"),
      ).toBe(DENIED);
      await s.asUser(u.outsider);
      expect(
        await s.expectMessage("select public.register_operator('  ','y','1','c','c@d.e','1')"),
      ).toBe("BLT:invalid_input");
      expect(
        await s.expectMessage(
          "select public.register_operator('x','y','1','c','not-an-email','1')",
        ),
      ).toBe("BLT:invalid_input");
    }));

  it("throttles unapproved applications per account", () =>
    withSession(async (s) => {
      await s.asUser(u.outsider);
      await register(s, "One");
      await register(s, "Two");
      await register(s, "Three");
      expect(
        await s.expectMessage("select public.register_operator('Four','y','1','c','c@d.e','1')"),
      ).toBe("BLT:too_many_pending");
    }));

  it("a pending operator's owner cannot approve themselves or manage routes", () =>
    withSession(async (s) => {
      await s.asUser(u.outsider);
      const id = (await register(s)).rows[0].id;
      expect(
        await s.expectError("update public.operators set status = 'APPROVED' where id = $1", [id]),
      ).toBe(DENIED);
      expect(await s.expectMessage("select public.decide_operator($1, 'APPROVE')", [id])).toBe(
        "BLT:forbidden",
      );
      expect(
        await s.expectError(
          "insert into public.routes (operator_id, code, name) values ($1, 'X', 'x')",
          [id],
        ),
      ).toBe(DENIED);
    }));
});

describe("operator review by platform admins", () => {
  it("approve, suspend and re-approve are audited with the acting admin", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      const approved = await s.query("select public.decide_operator($1, 'APPROVE') as status", [
        ids.opP,
      ]);
      expect(approved.rows[0].status).toBe("APPROVED");
      const op = await s.query(
        "select status, status_changed_by from public.operators where id = $1",
        [ids.opP],
      );
      expect(op.rows[0]).toEqual({ status: "APPROVED", status_changed_by: u.platformAdmin });

      expect(await s.expectMessage("select public.decide_operator($1, 'SUSPEND')", [ids.opP])).toBe(
        "BLT:note_required",
      );
      await s.query("select public.decide_operator($1, 'SUSPEND', 'safety review')", [ids.opP]);
      await s.query("select public.decide_operator($1, 'APPROVE')", [ids.opP]);

      const audit = await s.query(
        `select metadata ->> 'to' as to_status, actor_user_id from public.audit_logs
         where entity_type = 'operator' and entity_id = $1 and action = 'operator.status_changed'
         order by id`,
        [ids.opP],
      );
      expect(audit.rows.map((r) => r.to_status)).toEqual(["APPROVED", "SUSPENDED", "APPROVED"]);
      expect(audit.rows.every((r) => r.actor_user_id === u.platformAdmin)).toBe(true);
    }));

  it("rejects invalid transitions and unknown operators", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      expect(
        await s.expectMessage("select public.decide_operator($1, 'REJECT', 'no')", [ids.opA]),
      ).toBe("BLT:invalid_transition");
      expect(
        await s.expectMessage("select public.decide_operator($1, 'DELETE', 'x')", [ids.opP]),
      ).toBe("BLT:invalid_transition");
      expect(
        await s.expectMessage("select public.decide_operator($1, 'APPROVE')", [
          "00000000-0000-4000-8000-00000000dead",
        ]),
      ).toBe("BLT:not_found");
    }));

  it("non-admins (including owners of other tenants) cannot decide", () =>
    withSession(async (s) => {
      for (const user of [u.ownerA, u.ownerP, u.outsider]) {
        await s.asUser(user);
        expect(
          await s.expectMessage("select public.decide_operator($1, 'APPROVE')", [ids.opP]),
        ).toBe("BLT:forbidden");
      }
    }));

  it("the rejection note is readable but not writable by the owner, who can then resubmit", () =>
    withSession(async (s) => {
      await s.asUser(u.platformAdmin);
      await s.query("select public.decide_operator($1, 'REJECT', 'documents unclear')", [ids.opP]);

      await s.asUser(u.ownerP);
      const note = await s.query(
        "select review_note from public.operator_private_details where operator_id = $1",
        [ids.opP],
      );
      expect(note.rows[0].review_note).toBe("documents unclear");
      expect(
        await s.expectError(
          "update public.operator_private_details set review_note = 'approved!' where operator_id = $1",
          [ids.opP],
        ),
      ).toBe(DENIED);
      const fix = await s.query(
        "update public.operator_private_details set legal_name = 'Fixed Co' where operator_id = $1",
        [ids.opP],
      );
      expect(fix.rowCount).toBe(1);

      await s.asUser(u.ownerA);
      expect(await s.expectMessage("select public.resubmit_operator($1)", [ids.opP])).toBe(
        "BLT:forbidden",
      );
      await s.asUser(u.ownerP);
      await s.query("select public.resubmit_operator($1)", [ids.opP]);
      const op = await s.query("select status from public.operators where id = $1", [ids.opP]);
      expect(op.rows[0].status).toBe("PENDING");
      expect(await s.expectMessage("select public.resubmit_operator($1)", [ids.opP])).toBe(
        "BLT:invalid_transition",
      );
    }));
});

describe("member invitations", () => {
  it("an owner of an approved operator invites by e-mail; the invitee must accept", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      await s.query(
        "select public.invite_operator_member($1, ' Outsider@test.invalid ', 'DISPATCHER')",
        [ids.opA],
      );
      expect(
        await s.expectMessage(
          "select public.invite_operator_member($1, 'outsider@test.invalid', 'VIEWER')",
          [ids.opA],
        ),
      ).toBe("BLT:already_member");

      await s.asUser(u.outsider);
      // Invited is not a member yet: no tenant data.
      expect((await s.query("select 1 from public.vehicles")).rowCount).toBe(0);
      await s.query("select public.respond_to_invitation($1, true)", [ids.opA]);
      const vehicles = await s.query("select operator_id from public.vehicles");
      expect(vehicles.rows.length).toBeGreaterThan(0);
      expect(vehicles.rows.every((r) => r.operator_id === ids.opA)).toBe(true);
    }));

  it("declining removes the invitation", () =>
    withSession(async (s) => {
      await s.asUser(u.invitedA);
      await s.query("select public.respond_to_invitation($1, false)", [ids.opA]);
      const rows = await s.query(
        "select 1 from public.operator_members where operator_id = $1 and user_id = $2",
        [ids.opA, u.invitedA],
      );
      expect(rows.rowCount).toBe(0);
      expect(
        await s.expectMessage("select public.respond_to_invitation($1, true)", [ids.opA]),
      ).toBe("BLT:not_found");
    }));

  it("only owners of an approved operator may invite, and never as OWNER", () =>
    withSession(async (s) => {
      const invite = "select public.invite_operator_member($1, 'outsider@test.invalid', $2)";
      await s.asUser(u.adminA);
      expect(await s.expectMessage(invite, [ids.opA, "VIEWER"])).toBe("BLT:forbidden");
      await s.asUser(u.ownerB);
      expect(await s.expectMessage(invite, [ids.opA, "VIEWER"])).toBe("BLT:forbidden");
      await s.asUser(u.ownerP); // pending operator: not vetted yet
      expect(await s.expectMessage(invite, [ids.opP, "VIEWER"])).toBe("BLT:forbidden");
      await s.asUser(u.ownerA);
      expect(await s.expectMessage(invite, [ids.opA, "OWNER"])).toBe("BLT:invalid_role");
      expect(
        await s.expectMessage(
          "select public.invite_operator_member($1, 'nobody@test.invalid', 'VIEWER')",
          [ids.opA],
        ),
      ).toBe("BLT:user_not_found");
    }));

  it("an owner cannot activate, self-assign or grant ownership by writing rows directly", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectError(
          `insert into public.operator_members (operator_id, user_id, role, status, invited_by)
           values ($1, $2, 'VIEWER', 'ACTIVE', $3)`,
          [ids.opA, u.outsider, u.ownerA],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          "update public.operator_members set status = 'ACTIVE' where operator_id = $1 and user_id = $2",
          [ids.opA, u.invitedA],
        ),
      ).toBe(DENIED);
      expect(
        await s.expectError(
          "update public.operator_members set role = 'OWNER' where operator_id = $1 and user_id = $2",
          [ids.opA, u.adminA],
        ),
      ).toBe(DENIED);
      // Legitimate management still works.
      const role = await s.query(
        "update public.operator_members set role = 'VIEWER' where operator_id = $1 and user_id = $2",
        [ids.opA, u.dispatcherA],
      );
      expect(role.rowCount).toBe(1);
      const removed = await s.query(
        "delete from public.operator_members where operator_id = $1 and user_id = $2",
        [ids.opA, u.viewerA],
      );
      expect(removed.rowCount).toBe(1);
    }));

  it("the last active owner cannot be removed or demoted", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerA);
      expect(
        await s.expectMessage(
          "delete from public.operator_members where operator_id = $1 and user_id = $2",
          [ids.opA, u.ownerA],
        ),
      ).toBe("BLT:last_owner");
      expect(
        await s.expectMessage(
          "update public.operator_members set role = 'ADMIN' where operator_id = $1 and user_id = $2",
          [ids.opA, u.ownerA],
        ),
      ).toBe("BLT:last_owner");
      // Deleting the whole operator (cascade) is still possible for the platform.
      await s.asSuperuser();
      await s.query("delete from public.operators where id = $1", [ids.opP]);
    }));

  it("the member directory is tenant-scoped and masks e-mail addresses", () =>
    withSession(async (s) => {
      const list = "select * from public.list_operator_members($1)";
      await s.asUser(u.ownerA);
      const asOwner = await s.query(list, [ids.opA]);
      expect(asOwner.rows.length).toBe(5);
      const owner = asOwner.rows.find((r) => r.user_id === u.ownerA)!;
      expect(owner.display_name).toBe("ownerA");
      expect(owner.masked_email).toBe("ow***@test.invalid");
      expect(JSON.stringify(asOwner.rows)).not.toContain("ownerA@test.invalid");

      await s.asUser(u.viewerA);
      const asViewer = await s.query(list, [ids.opA]);
      expect(asViewer.rows.every((r) => r.masked_email === null)).toBe(true);

      await s.asUser(u.ownerB);
      expect(await s.expectMessage(list, [ids.opA])).toBe("BLT:forbidden");
      await s.asUser(u.invitedA); // invited, not yet a member
      expect(await s.expectMessage(list, [ids.opA])).toBe("BLT:forbidden");
    }));
});

describe("route applications", () => {
  const proposal = JSON.stringify({
    origin_name: "Origin",
    destination_name: "Destination",
    description: "desc",
    directions: [
      { direction_type: "OUTBOUND", name: "Out", stops: [{ name: "S1" }, { name: "S2" }] },
      { direction_type: "INBOUND", name: "In", stops: [] },
      { direction_type: "SIDEWAYS", name: "ignored" },
    ],
  });
  const submit = async (s: Session, code = "R-NEW") => {
    await s.asUser(u.ownerA);
    const app = await s.query<{ id: string }>(
      `insert into public.route_applications
         (operator_id, submitted_by, status, route_code, route_name, proposal)
       values ($1, $2, 'SUBMITTED', $3, 'New route', $4) returning id`,
      [ids.opA, u.ownerA, code, proposal],
    );
    return app.rows[0].id;
  };

  it("approval creates a DRAFT route with directions and no fabricated stops", () =>
    withSession(async (s) => {
      const appId = await submit(s);
      await s.asUser(u.platformAdmin);
      const decided = await s.query<{ route_id: string }>(
        "select public.decide_route_application($1, 'APPROVE') as route_id",
        [appId],
      );
      const routeId = decided.rows[0].route_id;
      const route = await s.query(
        "select status, operator_id, code, origin_name, published_at from public.routes where id = $1",
        [routeId],
      );
      expect(route.rows[0]).toEqual({
        status: "DRAFT",
        operator_id: ids.opA,
        code: "R-NEW",
        origin_name: "Origin",
        published_at: null,
      });
      const dirs = await s.query(
        "select direction_type, name from public.route_directions where route_id = $1 order by sort_order",
        [routeId],
      );
      expect(dirs.rows).toEqual([
        { direction_type: "OUTBOUND", name: "Out" },
        { direction_type: "INBOUND", name: "In" },
      ]);
      const stops = await s.query(
        `select 1 from public.route_stops rs join public.route_directions d on d.id = rs.direction_id
         where d.route_id = $1`,
        [routeId],
      );
      expect(stops.rowCount).toBe(0);
      const app = await s.query(
        "select status, reviewer_id, resulting_route_id from public.route_applications where id = $1",
        [appId],
      );
      expect(app.rows[0]).toEqual({
        status: "APPROVED",
        reviewer_id: u.platformAdmin,
        resulting_route_id: routeId,
      });
      // Still not public: a draft route is invisible to passengers.
      await s.asAnon();
      expect((await s.query("select 1 from public.routes where id = $1", [routeId])).rowCount).toBe(
        0,
      );
    }));

  it("request-changes and reject need a note; a decided application cannot be decided again", () =>
    withSession(async (s) => {
      const appId = await submit(s);
      await s.asUser(u.platformAdmin);
      const decide = "select public.decide_route_application($1, $2, $3)";
      expect(await s.expectMessage(decide, [appId, "REQUEST_CHANGES", " "])).toBe(
        "BLT:note_required",
      );
      await s.query(decide, [appId, "REQUEST_CHANGES", "add stops"]);
      expect(await s.expectMessage(decide, [appId, "APPROVE", null])).toBe(
        "BLT:invalid_transition",
      );

      // The operator edits and resubmits, then the admin rejects.
      await s.asUser(u.ownerA);
      const edited = await s.query(
        "update public.route_applications set status = 'SUBMITTED', route_name = 'v2' where id = $1",
        [appId],
      );
      expect(edited.rowCount).toBe(1);
      await s.asUser(u.platformAdmin);
      await s.query(decide, [appId, "REJECT", "duplicate"]);
      const app = await s.query(
        "select status, review_note from public.route_applications where id = $1",
        [appId],
      );
      expect(app.rows[0]).toEqual({ status: "REJECTED", review_note: "duplicate" });
    }));

  it("refuses a route code the operator already uses, and non-admin callers", () =>
    withSession(async (s) => {
      const appId = await submit(s, "T1"); // opA already has route T1
      for (const user of [u.ownerA, u.ownerB]) {
        await s.asUser(user);
        expect(
          await s.expectMessage("select public.decide_route_application($1, 'APPROVE')", [appId]),
        ).toBe("BLT:forbidden");
      }
      await s.asUser(u.platformAdmin);
      expect(
        await s.expectMessage("select public.decide_route_application($1, 'APPROVE')", [appId]),
      ).toBe("BLT:route_code_taken");
    }));

  it("an operator cannot read or decide another tenant's applications", () =>
    withSession(async (s) => {
      await s.asUser(u.ownerB);
      const rows = await s.query("select operator_id from public.route_applications");
      expect(rows.rows.every((r) => r.operator_id === ids.opB)).toBe(true);
      expect(
        await s.expectMessage("select public.decide_route_application($1, 'APPROVE')", [
          ids.a.application,
        ]),
      ).toBe("BLT:forbidden");
    }));
});

describe("workflow functions are not callable anonymously", () => {
  it.each([
    "select public.resubmit_operator('00000000-0000-4000-8000-000000000000')",
    "select public.decide_operator('00000000-0000-4000-8000-000000000000', 'APPROVE')",
    "select public.invite_operator_member('00000000-0000-4000-8000-000000000000', 'a@b.c', 'VIEWER')",
    "select public.respond_to_invitation('00000000-0000-4000-8000-000000000000', true)",
    "select * from public.list_operator_members('00000000-0000-4000-8000-000000000000')",
    "select public.decide_route_application('00000000-0000-4000-8000-000000000000', 'APPROVE')",
  ])("%s", (sql) =>
    withSession(async (s) => {
      await s.asAnon();
      expect(await s.expectError(sql)).toBe(DENIED);
    }),
  );
});
