-- BUS LIVE THAILAND — authorization helpers, grants and Row Level Security (Phase 1)
--
-- Model
--   anon           : passengers. May read only APPROVED operators' PUBLISHED route data.
--   authenticated  : signed-in users. Tenant access derives from operator_members
--                    (status ACTIVE) for auth.uid() — never from a client-supplied operator_id.
--   platform admin : row in platform_admins; cannot be self-assigned.
--   service_role   : server-side only (Workers secrets). Bypasses RLS.

-- ---------------------------------------------------------------- helpers
-- SECURITY DEFINER so policies can consult membership tables without RLS recursion.
-- They live in app_private, which is not exposed through the Data API.

create function app_private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_admins pa where pa.user_id = (select auth.uid())
  )
$$;

create function app_private.is_operator_member(op uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.operator_members m
    where m.operator_id = op and m.user_id = (select auth.uid()) and m.status = 'ACTIVE'
  )
$$;

create function app_private.has_operator_role(op uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.operator_members m
    where m.operator_id = op and m.user_id = (select auth.uid())
      and m.status = 'ACTIVE' and m.role = any (roles)
  )
$$;

-- Operational writes additionally require the operator itself to be APPROVED.
create function app_private.can_manage(op uuid, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.has_operator_role(op, roles)
     and exists (select 1 from public.operators o where o.id = op and o.status = 'APPROVED')
$$;

create function app_private.is_route_public(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.routes r join public.operators o on o.id = r.operator_id
    where r.id = rid and r.status = 'PUBLISHED' and o.status = 'APPROVED'
  )
$$;

create function app_private.is_direction_public(did uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.route_directions d
    where d.id = did and app_private.is_route_public(d.route_id)
  )
$$;

create function app_private.is_stop_public(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.route_stops rs
    where rs.stop_id = sid and app_private.is_direction_public(rs.direction_id)
  )
$$;

create function app_private.is_route_draft(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.routes r where r.id = rid and r.status = 'DRAFT')
$$;

create function app_private.is_direction_draft(did uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.route_directions d
    where d.id = did and app_private.is_route_draft(d.route_id)
  )
$$;

revoke all on schema app_private from public;
grant usage on schema app_private to anon, authenticated, service_role;
revoke execute on all functions in schema app_private from public;
grant execute on function
  app_private.is_platform_admin(),
  app_private.is_operator_member(uuid),
  app_private.has_operator_role(uuid, public.member_role[]),
  app_private.can_manage(uuid, public.member_role[]),
  app_private.is_route_public(uuid),
  app_private.is_direction_public(uuid),
  app_private.is_stop_public(uuid),
  app_private.is_route_draft(uuid),
  app_private.is_direction_draft(uuid),
  app_private.valid_province_codes(text[])
to anon, authenticated, service_role;

-- ---------------------------------------------------------------- grants
-- Start from zero and grant explicitly. Convention for every future migration:
-- a new table gets (1) RLS enabled, (2) explicit grants, (3) policies, (4) a test.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Passengers: public catalogue only (rows are further limited by RLS).
grant select on public.operators, public.routes, public.route_directions,
  public.stops, public.route_stops to anon;

grant select on public.profiles, public.platform_admins, public.operators,
  public.operator_private_details, public.operator_members, public.routes,
  public.route_directions, public.stops, public.route_stops, public.route_applications,
  public.vehicles, public.gps_devices, public.trips, public.vehicle_positions,
  public.vehicle_latest_positions, public.audit_logs to authenticated;

grant update (display_name) on public.profiles to authenticated;
-- Approval fields on operators (status, slug, is_demo, ...) are protected by the
-- guard_operators trigger in the next migration; RLS decides which rows are reachable.
grant update on public.operators, public.operator_private_details to authenticated;
grant insert, update, delete on public.operator_members, public.routes,
  public.route_directions, public.stops, public.route_stops, public.route_applications,
  public.vehicles, public.gps_devices, public.trips to authenticated;
-- No grants at all (service role only): gps_device_credentials.
-- Read-only for authenticated: vehicle_positions, vehicle_latest_positions, audit_logs,
-- platform_admins. Position writes go through the ingestion pipeline only.

-- ---------------------------------------------------------------- enable RLS
alter table public.profiles enable row level security;
alter table public.platform_admins enable row level security;
alter table public.operators enable row level security;
alter table public.operator_private_details enable row level security;
alter table public.operator_members enable row level security;
alter table public.routes enable row level security;
alter table public.route_directions enable row level security;
alter table public.stops enable row level security;
alter table public.route_stops enable row level security;
alter table public.route_applications enable row level security;
alter table public.vehicles enable row level security;
alter table public.gps_devices enable row level security;
alter table public.gps_device_credentials enable row level security;
alter table public.trips enable row level security;
alter table public.vehicle_positions enable row level security;
alter table public.vehicle_latest_positions enable row level security;
alter table public.audit_logs enable row level security;

-- ---------------------------------------------------------------- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or app_private.is_platform_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------- platform_admins
create policy platform_admins_select on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()) or app_private.is_platform_admin());

-- ---------------------------------------------------------------- operators
create policy operators_select_public on public.operators for select to anon, authenticated
  using (status = 'APPROVED');
create policy operators_select_member on public.operators for select to authenticated
  using (app_private.is_operator_member(id) or app_private.is_platform_admin());
-- Registration (INSERT) arrives in Phase 2 through a server-side workflow; no client INSERT.
create policy operators_update on public.operators for update to authenticated
  using (app_private.has_operator_role(id, '{OWNER,ADMIN}') or app_private.is_platform_admin())
  with check (app_private.has_operator_role(id, '{OWNER,ADMIN}') or app_private.is_platform_admin());

create policy operator_private_details_select on public.operator_private_details
  for select to authenticated
  using (app_private.has_operator_role(operator_id, '{OWNER,ADMIN}')
         or app_private.is_platform_admin());
create policy operator_private_details_update on public.operator_private_details
  for update to authenticated
  using (app_private.has_operator_role(operator_id, '{OWNER,ADMIN}')
         or app_private.is_platform_admin())
  with check (app_private.has_operator_role(operator_id, '{OWNER,ADMIN}')
              or app_private.is_platform_admin());

-- ---------------------------------------------------------------- operator_members
create policy operator_members_select on public.operator_members for select to authenticated
  using (user_id = (select auth.uid())
         or app_private.is_operator_member(operator_id)
         or app_private.is_platform_admin());
-- Only an ACTIVE OWNER (or a platform admin) manages membership in Phase 1.
create policy operator_members_insert on public.operator_members for insert to authenticated
  with check (app_private.has_operator_role(operator_id, '{OWNER}')
              or app_private.is_platform_admin());
create policy operator_members_update on public.operator_members for update to authenticated
  using (app_private.has_operator_role(operator_id, '{OWNER}') or app_private.is_platform_admin())
  with check (app_private.has_operator_role(operator_id, '{OWNER}')
              or app_private.is_platform_admin());
create policy operator_members_delete on public.operator_members for delete to authenticated
  using (app_private.has_operator_role(operator_id, '{OWNER}') or app_private.is_platform_admin());

-- ---------------------------------------------------------------- routes
create policy routes_select_public on public.routes for select to anon, authenticated
  using (status = 'PUBLISHED' and app_private.is_route_public(id));
create policy routes_select_member on public.routes for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy routes_insert on public.routes for insert to authenticated
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
              or app_private.is_platform_admin());
create policy routes_update on public.routes for update to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}') or app_private.is_platform_admin())
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
              or app_private.is_platform_admin());
create policy routes_delete on public.routes for delete to authenticated
  using ((status = 'DRAFT' and app_private.can_manage(operator_id, '{OWNER,ADMIN}'))
         or app_private.is_platform_admin());

-- ---------------------------------------------------------------- route_directions
-- Operators may change directions/stops only while the route is DRAFT, so published
-- passenger-facing data cannot change without going back through platform approval.
create policy route_directions_select_public on public.route_directions
  for select to anon, authenticated using (app_private.is_route_public(route_id));
create policy route_directions_select_member on public.route_directions
  for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy route_directions_insert on public.route_directions for insert to authenticated
  with check ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
               and app_private.is_route_draft(route_id))
              or app_private.is_platform_admin());
create policy route_directions_update on public.route_directions for update to authenticated
  using ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
          and app_private.is_route_draft(route_id))
         or app_private.is_platform_admin())
  with check ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
               and app_private.is_route_draft(route_id))
              or app_private.is_platform_admin());
create policy route_directions_delete on public.route_directions for delete to authenticated
  using ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
          and app_private.is_route_draft(route_id))
         or app_private.is_platform_admin());

-- ---------------------------------------------------------------- stops
create policy stops_select_public on public.stops for select to anon, authenticated
  using (app_private.is_stop_public(id));
create policy stops_select_member on public.stops for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy stops_insert on public.stops for insert to authenticated
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
              or app_private.is_platform_admin());
create policy stops_update on public.stops for update to authenticated
  using ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
          and not app_private.is_stop_public(id))
         or app_private.is_platform_admin())
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
              or app_private.is_platform_admin());
create policy stops_delete on public.stops for delete to authenticated
  using ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
          and not app_private.is_stop_public(id))
         or app_private.is_platform_admin());

-- ---------------------------------------------------------------- route_stops
create policy route_stops_select_public on public.route_stops for select to anon, authenticated
  using (app_private.is_direction_public(direction_id));
create policy route_stops_select_member on public.route_stops for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy route_stops_insert on public.route_stops for insert to authenticated
  with check ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
               and app_private.is_direction_draft(direction_id))
              or app_private.is_platform_admin());
create policy route_stops_update on public.route_stops for update to authenticated
  using ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
          and app_private.is_direction_draft(direction_id))
         or app_private.is_platform_admin())
  with check ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
               and app_private.is_direction_draft(direction_id))
              or app_private.is_platform_admin());
create policy route_stops_delete on public.route_stops for delete to authenticated
  using ((app_private.can_manage(operator_id, '{OWNER,ADMIN}')
          and app_private.is_direction_draft(direction_id))
         or app_private.is_platform_admin());

-- ---------------------------------------------------------------- route_applications
create policy route_applications_select on public.route_applications for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy route_applications_insert on public.route_applications for insert to authenticated
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
              and status in ('DRAFT', 'SUBMITTED')
              and submitted_by = (select auth.uid()));
create policy route_applications_update_operator on public.route_applications
  for update to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
         and status in ('DRAFT', 'NEEDS_CHANGES'))
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}')
              and status in ('DRAFT', 'SUBMITTED'));
create policy route_applications_update_admin on public.route_applications
  for update to authenticated
  using (app_private.is_platform_admin()) with check (app_private.is_platform_admin());
create policy route_applications_delete on public.route_applications for delete to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}') and status = 'DRAFT');

-- ---------------------------------------------------------------- vehicles
create policy vehicles_select on public.vehicles for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy vehicles_insert on public.vehicles for insert to authenticated
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN,DISPATCHER}'));
create policy vehicles_update on public.vehicles for update to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN,DISPATCHER}'))
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN,DISPATCHER}'));
create policy vehicles_delete on public.vehicles for delete to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}'));

-- ---------------------------------------------------------------- gps_devices
create policy gps_devices_select on public.gps_devices for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy gps_devices_insert on public.gps_devices for insert to authenticated
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}'));
create policy gps_devices_update on public.gps_devices for update to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}'))
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN}'));
create policy gps_devices_delete on public.gps_devices for delete to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}'));

-- gps_device_credentials: RLS enabled, intentionally NO policies and NO grants.

-- ---------------------------------------------------------------- trips
create policy trips_select on public.trips for select to authenticated
  using (app_private.is_operator_member(operator_id)
         or driver_user_id = (select auth.uid())
         or app_private.is_platform_admin());
create policy trips_insert on public.trips for insert to authenticated
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN,DISPATCHER}'));
create policy trips_update on public.trips for update to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN,DISPATCHER}'))
  with check (app_private.can_manage(operator_id, '{OWNER,ADMIN,DISPATCHER}'));
create policy trips_delete on public.trips for delete to authenticated
  using (app_private.can_manage(operator_id, '{OWNER,ADMIN}') and status = 'SCHEDULED');

-- ---------------------------------------------------------------- positions (read-only)
create policy vehicle_positions_select on public.vehicle_positions for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());
create policy vehicle_latest_positions_select on public.vehicle_latest_positions
  for select to authenticated
  using (app_private.is_operator_member(operator_id) or app_private.is_platform_admin());

-- ---------------------------------------------------------------- audit_logs (read-only)
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (app_private.is_platform_admin()
         or (operator_id is not null
             and app_private.has_operator_role(operator_id, '{OWNER,ADMIN}')));
