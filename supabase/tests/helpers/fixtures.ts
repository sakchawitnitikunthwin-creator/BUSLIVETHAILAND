import { getPool } from "./session";

/**
 * Two approved tenants (A, B) and one pending tenant (P), each with their own users and
 * private data. Created once by the superuser; tests then only *read or attempt* changes
 * inside rolled-back transactions.
 */
export const ids = {
  users: {
    ownerA: "a0000000-0000-4000-8000-000000000001",
    adminA: "a0000000-0000-4000-8000-000000000002",
    dispatcherA: "a0000000-0000-4000-8000-000000000003",
    viewerA: "a0000000-0000-4000-8000-000000000004",
    invitedA: "a0000000-0000-4000-8000-000000000005",
    driverA: "a0000000-0000-4000-8000-000000000006",
    ownerB: "b0000000-0000-4000-8000-000000000001",
    ownerP: "c0000000-0000-4000-8000-000000000001",
    platformAdmin: "d0000000-0000-4000-8000-000000000001",
    outsider: "e0000000-0000-4000-8000-000000000001",
  },
  opA: "a1000000-0000-4000-8000-000000000000",
  opB: "b1000000-0000-4000-8000-000000000000",
  opP: "c1000000-0000-4000-8000-000000000000",
  demoOperator: "00000000-0000-4000-a000-000000000001",
  demoRoute: "00000000-0000-4000-a000-000000000010",
  demoDirection: "00000000-0000-4000-a000-000000000020",
  a: {
    publishedRoute: "a2000000-0000-4000-8000-000000000001",
    draftRoute: "a2000000-0000-4000-8000-000000000002",
    publishedDirection: "a3000000-0000-4000-8000-000000000001",
    draftDirection: "a3000000-0000-4000-8000-000000000002",
    publicStop: "a4000000-0000-4000-8000-000000000001",
    draftStop: "a4000000-0000-4000-8000-000000000002",
    vehicle: "a5000000-0000-4000-8000-000000000001",
    device: "a6000000-0000-4000-8000-000000000001",
    trip: "a7000000-0000-4000-8000-000000000001",
    application: "a8000000-0000-4000-8000-000000000001",
  },
  b: {
    draftRoute: "b2000000-0000-4000-8000-000000000002",
    draftDirection: "b3000000-0000-4000-8000-000000000002",
    stop: "b4000000-0000-4000-8000-000000000002",
    vehicle: "b5000000-0000-4000-8000-000000000001",
    device: "b6000000-0000-4000-8000-000000000001",
    trip: "b7000000-0000-4000-8000-000000000001",
    application: "b8000000-0000-4000-8000-000000000001",
  },
} as const;

export async function loadFixtures(): Promise<void> {
  const db = getPool();
  const already = await db.query("select 1 from public.operators where id = $1", [ids.opA]);
  if (already.rowCount) return;

  const u = ids.users;
  const client = await db.connect();
  try {
    await client.query("begin");
    for (const [name, id] of Object.entries(u)) {
      await client.query(
        "insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
        [id, `${name}@test.invalid`, JSON.stringify({ display_name: name })],
      );
    }
    await client.query("insert into public.platform_admins (user_id, note) values ($1, 'test')", [
      u.platformAdmin,
    ]);

    await client.query(
      `insert into public.operators (id, slug, display_name, status, public_tracking_enabled) values
         ($1, 'test-op-a', 'Test Operator A', 'APPROVED', true),
         ($2, 'test-op-b', 'Test Operator B', 'APPROVED', true),
         ($3, 'test-op-p', 'Test Operator P', 'PENDING', false)`,
      [ids.opA, ids.opB, ids.opP],
    );
    await client.query(
      `insert into public.operator_private_details (operator_id, legal_name, contact_email) values
         ($1, 'A Legal Co', 'private-a@test.invalid'),
         ($2, 'B Legal Co', 'private-b@test.invalid'),
         ($3, 'P Legal Co', 'private-p@test.invalid')`,
      [ids.opA, ids.opB, ids.opP],
    );
    await client.query(
      `insert into public.operator_members (operator_id, user_id, role, status) values
         ($1, $4, 'OWNER', 'ACTIVE'),
         ($1, $5, 'ADMIN', 'ACTIVE'),
         ($1, $6, 'DISPATCHER', 'ACTIVE'),
         ($1, $7, 'VIEWER', 'ACTIVE'),
         ($1, $8, 'ADMIN', 'INVITED'),
         ($2, $9, 'OWNER', 'ACTIVE'),
         ($3, $10, 'OWNER', 'ACTIVE')`,
      [
        ids.opA,
        ids.opB,
        ids.opP,
        u.ownerA,
        u.adminA,
        u.dispatcherA,
        u.viewerA,
        u.invitedA,
        u.ownerB,
        u.ownerP,
      ],
    );

    await client.query(
      `insert into public.routes (id, operator_id, code, name, status) values
         ($1, $3, 'T1', 'A published', 'PUBLISHED'),
         ($2, $3, 'T2', 'A draft', 'DRAFT'),
         ($4, $5, 'T2', 'B draft', 'DRAFT')`,
      [ids.a.publishedRoute, ids.a.draftRoute, ids.opA, ids.b.draftRoute, ids.opB],
    );
    await client.query(
      `insert into public.route_directions (id, route_id, operator_id, direction_type, name) values
         ($1, $2, $7, 'OUTBOUND', 'A pub out'),
         ($3, $4, $7, 'OUTBOUND', 'A draft out'),
         ($5, $6, $8, 'OUTBOUND', 'B draft out')`,
      [
        ids.a.publishedDirection,
        ids.a.publishedRoute,
        ids.a.draftDirection,
        ids.a.draftRoute,
        ids.b.draftDirection,
        ids.b.draftRoute,
        ids.opA,
        ids.opB,
      ],
    );
    await client.query(
      `insert into public.stops (id, operator_id, name, latitude, longitude) values
         ($1, $4, 'A public stop', 13.70, 100.50),
         ($2, $4, 'A draft stop', 13.71, 100.51),
         ($3, $5, 'B stop', 13.72, 100.52)`,
      [ids.a.publicStop, ids.a.draftStop, ids.b.stop, ids.opA, ids.opB],
    );
    await client.query(
      `insert into public.route_stops (direction_id, stop_id, operator_id, sequence) values
         ($1, $2, $7, 1), ($3, $4, $7, 1), ($5, $6, $8, 1)`,
      [
        ids.a.publishedDirection,
        ids.a.publicStop,
        ids.a.draftDirection,
        ids.a.draftStop,
        ids.b.draftDirection,
        ids.b.stop,
        ids.opA,
        ids.opB,
      ],
    );
    await client.query(
      `insert into public.vehicles (id, operator_id, fleet_number, public_label, registration_number)
       values ($1, $3, 'A-1', 'Bus A1', 'SECRET-REG-A'), ($2, $4, 'B-1', 'Bus B1', 'SECRET-REG-B')`,
      [ids.a.vehicle, ids.b.vehicle, ids.opA, ids.opB],
    );
    await client.query(
      `insert into public.gps_devices (id, operator_id, vehicle_id, device_type, label) values
         ($1, $3, $5, 'DRIVER_PHONE', 'A phone'), ($2, $4, $6, 'DEDICATED_TRACKER', 'B tracker')`,
      [ids.a.device, ids.b.device, ids.opA, ids.opB, ids.a.vehicle, ids.b.vehicle],
    );
    await client.query(
      `insert into public.gps_device_credentials (device_id, secret_hash) values
         ($1, 'hash-a'), ($2, 'hash-b')`,
      [ids.a.device, ids.b.device],
    );
    await client.query(
      `insert into public.trips (id, operator_id, vehicle_id, direction_id, driver_user_id, status,
                                 actual_start_at)
       values ($1, $3, $5, $7, $9, 'ACTIVE', now()), ($2, $4, $6, $8, null, 'ACTIVE', now())`,
      [
        ids.a.trip,
        ids.b.trip,
        ids.opA,
        ids.opB,
        ids.a.vehicle,
        ids.b.vehicle,
        ids.a.publishedDirection,
        ids.b.draftDirection,
        u.driverA,
      ],
    );
    // Test-only positions, explicitly marked SIMULATED.
    for (const [op, vehicle, trip, device] of [
      [ids.opA, ids.a.vehicle, ids.a.trip, ids.a.device],
      [ids.opB, ids.b.vehicle, ids.b.trip, ids.b.device],
    ]) {
      await client.query(
        `insert into public.vehicle_positions
           (operator_id, vehicle_id, trip_id, device_id, latitude, longitude, accuracy_m,
            recorded_at, source)
         values ($1, $2, $3, $4, 13.7001234567, 100.5001234567, 7, now(), 'SIMULATED')`,
        [op, vehicle, trip, device],
      );
      await client.query(
        `insert into public.vehicle_latest_positions
           (vehicle_id, operator_id, trip_id, latitude, longitude, accuracy_m, recorded_at, source)
         values ($2, $1, $3, 13.7001234567, 100.5001234567, 7, now(), 'SIMULATED')`,
        [op, vehicle, trip],
      );
    }
    await client.query(
      `insert into public.route_applications (id, operator_id, submitted_by, status, route_code,
                                              route_name)
       values ($1, $3, $5, 'DRAFT', 'T9', 'A app'), ($2, $4, $6, 'SUBMITTED', 'T9', 'B app')`,
      [ids.a.application, ids.b.application, ids.opA, ids.opB, u.ownerA, u.ownerB],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
