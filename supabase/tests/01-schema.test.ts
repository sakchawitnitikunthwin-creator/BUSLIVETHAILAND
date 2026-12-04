import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrationFiles } from "./helpers/database";
import { loadFixtures } from "./helpers/fixtures";
import { closePool, getPool } from "./helpers/session";

beforeAll(loadFixtures);
afterAll(closePool);

describe("schema", () => {
  it("migrations apply cleanly", async () => {
    // global-setup already applied shim + all migrations + seed (twice); reaching here = success.
    expect(migrationFiles().length).toBeGreaterThanOrEqual(3);
    const { rows } = await getPool().query(
      "select count(*)::int as n from pg_tables where schemaname = 'public'",
    );
    expect(rows[0].n).toBe(17);
  });

  it("every table in public has row level security enabled", async () => {
    const { rows } = await getPool().query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("anon is granted nothing beyond SELECT on the public catalogue and live view", async () => {
    const { rows } = await getPool().query(
      `select table_name, privilege_type from information_schema.role_table_grants
       where grantee = 'anon' and table_schema = 'public' order by 1, 2`,
    );
    expect(rows.every((r) => r.privilege_type === "SELECT")).toBe(true);
    expect(rows.map((r) => r.table_name)).toEqual([
      "operators",
      "public_live_vehicles",
      "route_directions",
      "route_stops",
      "routes",
      "stops",
    ]);
  });

  it("browser roles have no privileges on device credentials", async () => {
    const { rows } = await getPool().query(
      `select grantee from information_schema.role_table_grants
       where table_name = 'gps_device_credentials' and grantee in ('anon', 'authenticated')`,
    );
    expect(rows).toEqual([]);
  });

  it("every SECURITY DEFINER function pins its search_path", async () => {
    const { rows } = await getPool().query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'app_private') and p.prosecdef
         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c
                         where c like 'search_path=%')`,
    );
    expect(rows).toEqual([]);
  });

  it("seed data is entirely flagged as demo", async () => {
    const db = getPool();
    const demoOp = await db.query(
      "select is_demo, display_name from public.operators where slug = 'demo-operator'",
    );
    expect(demoOp.rows[0].is_demo).toBe(true);
    expect(demoOp.rows[0].display_name).toContain("[DEMO]");
    const notFlagged = await db.query(
      `select 'route' from public.routes r join public.operators o on o.id = r.operator_id
         where o.slug = 'demo-operator' and not r.is_demo
       union all
       select 'stop' from public.stops s join public.operators o on o.id = s.operator_id
         where o.slug = 'demo-operator' and not s.is_demo`,
    );
    expect(notFlagged.rows).toEqual([]);
  });

  it("the seed contains no GPS positions", async () => {
    const { rows } = await getPool().query(
      `select count(*)::int as n from public.vehicle_latest_positions p
       join public.operators o on o.id = p.operator_id where o.slug = 'demo-operator'`,
    );
    expect(rows[0].n).toBe(0);
  });

  it("rejects coordinates outside Thailand's bounding box and bad province codes", async () => {
    const db = getPool();
    await expect(
      db.query(
        `insert into public.stops (operator_id, name, latitude, longitude)
         values ('00000000-0000-4000-a000-000000000001', 'swapped', 100.5, 13.7)`,
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      db.query(
        `insert into public.routes (operator_id, code, name, province_codes)
         values ('00000000-0000-4000-a000-000000000001', 'X', 'x', '{Bangkok}')`,
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("allows only one ACTIVE trip per vehicle and unique stop sequence per direction", async () => {
    const db = getPool();
    await expect(
      db.query(
        `insert into public.trips (operator_id, vehicle_id, direction_id, status)
         select operator_id, vehicle_id, direction_id, 'ACTIVE' from public.trips limit 1`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
    await expect(
      db.query(
        `insert into public.route_stops (direction_id, stop_id, operator_id, sequence)
         select direction_id, stop_id, operator_id, sequence from public.route_stops limit 1`,
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });
});
