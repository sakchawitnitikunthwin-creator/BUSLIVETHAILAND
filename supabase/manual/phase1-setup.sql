-- BUS LIVE THAILAND — Phase 1 database setup for the Supabase SQL Editor.
--
-- GENERATED FILE: this is supabase/migrations/*.sql concatenated in order, wrapped in one
-- transaction (if anything fails, nothing is applied). Do not edit by hand.
-- Use it only when you cannot run `supabase db push`. Run it ONCE on a fresh project.

begin;

-- ==================== 20261204000100_core_schema.sql ====================
-- BUS LIVE THAILAND — core multi-tenant schema (Phase 1)
-- Every tenant-owned table carries operator_id. Child tables use composite
-- foreign keys (id, operator_id) so a row can never point at another tenant's parent.

create schema if not exists app_private;

-- ---------------------------------------------------------------- enums
create type public.operator_status as enum ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');
create type public.member_role as enum ('OWNER', 'ADMIN', 'DISPATCHER', 'VIEWER');
create type public.member_status as enum ('INVITED', 'ACTIVE', 'SUSPENDED', 'REMOVED');
create type public.route_application_status as enum
  ('DRAFT', 'SUBMITTED', 'NEEDS_CHANGES', 'APPROVED', 'REJECTED');
create type public.route_status as enum ('DRAFT', 'PUBLISHED', 'SUSPENDED', 'ARCHIVED');
create type public.transport_mode as enum
  ('BUS', 'MINIBUS', 'VAN', 'SONGTHAEW', 'BOAT', 'RAIL', 'OTHER');
create type public.direction_type as enum ('OUTBOUND', 'INBOUND', 'LOOP');
create type public.vehicle_status as enum ('ACTIVE', 'INACTIVE', 'MAINTENANCE', 'RETIRED');
create type public.device_type as enum ('DEDICATED_TRACKER', 'DRIVER_PHONE');
create type public.device_status as enum ('ACTIVE', 'DISABLED');
create type public.trip_status as enum ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED');
-- SIMULATED exists so demo positions can never be mistaken for real GPS.
create type public.position_source as enum ('DEDICATED_TRACKER', 'DRIVER_PHONE', 'SIMULATED');

-- ---------------------------------------------------------------- helpers
create function app_private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function app_private.forbid_operator_id_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.operator_id is distinct from old.operator_id then
    raise exception 'operator_id is immutable' using errcode = '42501';
  end if;
  return new;
end $$;

-- ISO 3166-2:TH codes, e.g. TH-10. Format check only; no province list is invented here.
create function app_private.valid_province_codes(codes text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(c ~ '^TH-[0-9]{2}$'), true) from unnest(codes) as c
$$;

-- ---------------------------------------------------------------- identity
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Platform-wide admins. Deliberately NOT an operator role. No client can write this table;
-- rows are added only with privileged SQL / service role (see docs/SECURITY.md).
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- tenants
create table public.operators (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  display_name text not null check (char_length(display_name) between 1 and 200),
  description text check (char_length(description) <= 2000),
  website_url text check (website_url ~ '^https?://' and char_length(website_url) <= 500),
  public_contact_phone text check (char_length(public_contact_phone) <= 40),
  status public.operator_status not null default 'PENDING',
  -- Operator-level consent switch: no vehicle of this operator is shown publicly unless true.
  public_tracking_enabled boolean not null default false,
  is_demo boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  status_changed_at timestamptz,
  status_changed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Private verification data lives apart from the public profile so that a
-- public SELECT policy on operators can never leak it.
create table public.operator_private_details (
  operator_id uuid primary key references public.operators (id) on delete cascade,
  legal_name text check (char_length(legal_name) <= 300),
  business_registration_number text check (char_length(business_registration_number) <= 60),
  contact_name text check (char_length(contact_name) <= 200),
  contact_email text check (char_length(contact_email) <= 320),
  contact_phone text check (char_length(contact_phone) <= 40),
  address text check (char_length(address) <= 1000),
  review_note text check (char_length(review_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.operator_members (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'VIEWER',
  status public.member_status not null default 'INVITED',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (operator_id, user_id)
);
create index operator_members_user_idx on public.operator_members (user_id);

-- ---------------------------------------------------------------- routes
create table public.routes (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  code text not null check (char_length(code) between 1 and 30),
  name text not null check (char_length(name) between 1 and 200),
  description text check (char_length(description) <= 2000),
  origin_name text check (char_length(origin_name) <= 200),
  destination_name text check (char_length(destination_name) <= 200),
  transport_mode public.transport_mode not null default 'BUS',
  province_codes text[] not null default '{}'
    check (app_private.valid_province_codes(province_codes)),
  status public.route_status not null default 'DRAFT',
  is_demo boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Route codes are NOT globally unique in Thailand; scope uniqueness to the operator.
  unique (operator_id, code),
  unique (id, operator_id)
);
create index routes_status_idx on public.routes (status);
create index routes_province_codes_idx on public.routes using gin (province_codes);

create table public.route_directions (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null,
  operator_id uuid not null,
  direction_type public.direction_type not null,
  name text not null check (char_length(name) between 1 and 200),
  origin_name text check (char_length(origin_name) <= 200),
  destination_name text check (char_length(destination_name) <= 200),
  -- GeoJSON LineString. Null until a verified geometry is supplied; never fabricated.
  geometry jsonb check (geometry is null or geometry ->> 'type' = 'LineString'),
  geometry_verified boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (route_id, operator_id) references public.routes (id, operator_id) on delete cascade,
  unique (id, operator_id)
);
create index route_directions_route_idx on public.route_directions (route_id);

-- Design decision: stops are operator-owned in the MVP (simple, strict tenant isolation).
-- A shared canonical stop registry can be layered on later without changing route_stops.
create table public.stops (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  name_en text check (char_length(name_en) <= 200),
  -- Loose bounding box around Thailand; rejects obviously wrong coordinates (e.g. swapped lat/lng).
  latitude double precision not null check (latitude between 5.0 and 21.0),
  longitude double precision not null check (longitude between 97.0 and 106.0),
  province_code text check (province_code ~ '^TH-[0-9]{2}$'),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, operator_id)
);
create index stops_operator_idx on public.stops (operator_id);

create table public.route_stops (
  id uuid primary key default gen_random_uuid(),
  direction_id uuid not null,
  stop_id uuid not null,
  operator_id uuid not null,
  sequence integer not null check (sequence > 0),
  distance_from_start_m numeric(10, 1) check (distance_from_start_m >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (direction_id, operator_id)
    references public.route_directions (id, operator_id) on delete cascade,
  foreign key (stop_id, operator_id) references public.stops (id, operator_id) on delete restrict,
  constraint route_stops_direction_sequence_key unique (direction_id, sequence)
    deferrable initially immediate
);
create index route_stops_stop_idx on public.route_stops (stop_id);

create table public.route_applications (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  submitted_by uuid references auth.users (id) on delete set null,
  status public.route_application_status not null default 'DRAFT',
  route_code text not null check (char_length(route_code) between 1 and 30),
  route_name text not null check (char_length(route_name) between 1 and 200),
  transport_mode public.transport_mode not null default 'BUS',
  province_codes text[] not null default '{}'
    check (app_private.valid_province_codes(province_codes)),
  -- Proposed directions/stops; shape is validated by the API (Zod) before insert.
  proposal jsonb not null default '{}'::jsonb check (jsonb_typeof(proposal) = 'object'),
  evidence_notes text check (char_length(evidence_notes) <= 5000),
  reviewer_id uuid references auth.users (id) on delete set null,
  review_note text check (char_length(review_note) <= 2000),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  resulting_route_id uuid references public.routes (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index route_applications_operator_idx on public.route_applications (operator_id);
create index route_applications_status_idx on public.route_applications (status);

-- ---------------------------------------------------------------- fleet
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  fleet_number text not null check (char_length(fleet_number) between 1 and 40),
  -- The only vehicle identifier ever shown to passengers.
  public_label text check (char_length(public_label) <= 60),
  -- Private: never exposed through public views or endpoints.
  registration_number text check (char_length(registration_number) <= 40),
  vehicle_type public.transport_mode not null default 'BUS',
  capacity integer check (capacity between 1 and 500),
  status public.vehicle_status not null default 'ACTIVE',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (operator_id, fleet_number),
  unique (id, operator_id)
);

create table public.gps_devices (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  vehicle_id uuid,
  device_type public.device_type not null,
  label text not null check (char_length(label) between 1 and 120),
  status public.device_status not null default 'ACTIVE',
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (vehicle_id, operator_id) references public.vehicles (id, operator_id)
    on delete set null (vehicle_id),
  unique (id, operator_id)
);
create index gps_devices_operator_idx on public.gps_devices (operator_id);
create index gps_devices_vehicle_idx on public.gps_devices (vehicle_id);

-- Device secrets: only a hash is stored, in a table no browser role can read.
create table public.gps_device_credentials (
  device_id uuid primary key references public.gps_devices (id) on delete cascade,
  secret_hash text not null,
  created_at timestamptz not null default now(),
  rotated_at timestamptz
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  operator_id uuid not null references public.operators (id) on delete cascade,
  vehicle_id uuid not null,
  direction_id uuid not null,
  driver_user_id uuid references auth.users (id) on delete set null,
  status public.trip_status not null default 'SCHEDULED',
  -- Trip-level consent switch for public display.
  public_tracking boolean not null default true,
  scheduled_start_at timestamptz,
  actual_start_at timestamptz,
  actual_end_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (vehicle_id, operator_id) references public.vehicles (id, operator_id)
    on delete restrict,
  foreign key (direction_id, operator_id) references public.route_directions (id, operator_id)
    on delete restrict,
  unique (id, operator_id),
  check (actual_end_at is null or actual_start_at is null or actual_end_at >= actual_start_at)
);
create unique index trips_one_active_per_vehicle on public.trips (vehicle_id)
  where status = 'ACTIVE';
create index trips_operator_status_idx on public.trips (operator_id, status);
create index trips_direction_idx on public.trips (direction_id);
create index trips_driver_idx on public.trips (driver_user_id);

-- ---------------------------------------------------------------- positions
-- Raw history. Written only by the server-side ingestion pipeline (Phase 4).
-- Retention: detailed samples are intended to be pruned after 30 days (job added in Phase 4/6).
create table public.vehicle_positions (
  id bigint generated always as identity primary key,
  operator_id uuid not null,
  vehicle_id uuid not null,
  trip_id uuid references public.trips (id) on delete set null,
  device_id uuid references public.gps_devices (id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m real check (accuracy_m >= 0),
  speed_mps real check (speed_mps >= 0),
  heading_deg real check (heading_deg >= 0 and heading_deg < 360),
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  source public.position_source not null,
  foreign key (vehicle_id, operator_id) references public.vehicles (id, operator_id)
    on delete cascade
);
create index vehicle_positions_vehicle_time_idx
  on public.vehicle_positions (vehicle_id, recorded_at desc);
create index vehicle_positions_received_idx on public.vehicle_positions (received_at);

-- One row per vehicle; what the live map reads.
create table public.vehicle_latest_positions (
  vehicle_id uuid primary key,
  operator_id uuid not null,
  trip_id uuid references public.trips (id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m real check (accuracy_m >= 0),
  speed_mps real check (speed_mps >= 0),
  heading_deg real check (heading_deg >= 0 and heading_deg < 360),
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  source public.position_source not null,
  foreign key (vehicle_id, operator_id) references public.vehicles (id, operator_id)
    on delete cascade
);
create index vehicle_latest_positions_trip_idx on public.vehicle_latest_positions (trip_id);

-- ---------------------------------------------------------------- audit
-- Append-only. Must never contain passwords, tokens or device secrets.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users (id) on delete set null,
  operator_id uuid references public.operators (id) on delete set null,
  action text not null check (char_length(action) between 1 and 100),
  entity_type text not null check (char_length(entity_type) between 1 and 60),
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_operator_idx on public.audit_logs (operator_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

-- ---------------------------------------------------------------- triggers
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'operators', 'operator_private_details', 'operator_members', 'routes',
    'route_directions', 'stops', 'route_stops', 'route_applications', 'vehicles',
    'gps_devices', 'trips'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function app_private.set_updated_at()', t);
  end loop;

  foreach t in array array[
    'operator_members', 'routes', 'route_directions', 'stops', 'route_stops',
    'route_applications', 'vehicles', 'gps_devices', 'trips', 'vehicle_positions',
    'vehicle_latest_positions'
  ] loop
    execute format(
      'create trigger forbid_operator_id_change before update on public.%I
         for each row execute function app_private.forbid_operator_id_change()', t);
  end loop;
end $$;

-- Create a profile row for every new auth user.
create function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(new.raw_user_meta_data ->> 'display_name', 120), ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- ==================== 20261204000200_authz_and_rls.sql ====================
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

-- ==================== 20261204000300_guards_audit_public_views.sql ====================
-- BUS LIVE THAILAND — approval guards, audit triggers, public live view (Phase 1)

-- True when the statement is executed directly by a browser-facing role that is not a
-- platform admin. Server-side code (service_role) and SECURITY DEFINER workflows are exempt.
create function app_private.is_untrusted_caller() returns boolean
language sql stable set search_path = '' as $$
  select current_user in ('anon', 'authenticated') and not app_private.is_platform_admin()
$$;
revoke execute on function app_private.is_untrusted_caller() from public;
grant execute on function app_private.is_untrusted_caller() to anon, authenticated, service_role;

-- ---------------------------------------------------------------- operators guard
-- Operator members may edit their public profile, but approval state is platform-owned.
create function app_private.guard_operators() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app_private.is_untrusted_caller() and (
       new.status is distinct from old.status
    or new.slug is distinct from old.slug
    or new.is_demo is distinct from old.is_demo
    or new.created_by is distinct from old.created_by
    or new.status_changed_at is distinct from old.status_changed_at
    or new.status_changed_by is distinct from old.status_changed_by
  ) then
    raise exception 'only a platform admin can change operator approval fields'
      using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    new.status_changed_at := now();
    new.status_changed_by := (select auth.uid());
  end if;
  return new;
end $$;
create trigger guard_operators before update on public.operators
  for each row execute function app_private.guard_operators();

-- ---------------------------------------------------------------- routes guard
-- Operators create and edit DRAFT routes; only the platform publishes.
create function app_private.guard_routes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app_private.is_untrusted_caller() and (new.status <> 'DRAFT' or new.is_demo) then
      raise exception 'new routes must be created as DRAFT' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and new.published_at is null then
      new.published_at := now();
    end if;
    return new;
  end if;

  if app_private.is_untrusted_caller() and (
       new.status is distinct from old.status
    or new.is_demo is distinct from old.is_demo
    or new.published_at is distinct from old.published_at
  ) then
    raise exception 'only a platform admin can change route publication fields'
      using errcode = '42501';
  end if;
  if new.status = 'PUBLISHED' and old.status <> 'PUBLISHED' then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger guard_routes before insert or update on public.routes
  for each row execute function app_private.guard_routes();

-- ---------------------------------------------------------------- route_applications guard
create function app_private.guard_route_applications() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app_private.is_untrusted_caller() and (
         new.reviewer_id is not null or new.review_note is not null
      or new.reviewed_at is not null or new.resulting_route_id is not null
    ) then
      raise exception 'review fields are set by platform admins only' using errcode = '42501';
    end if;
    if new.status = 'SUBMITTED' and new.submitted_at is null then
      new.submitted_at := now();
    end if;
    return new;
  end if;

  if app_private.is_untrusted_caller() and (
       new.reviewer_id is distinct from old.reviewer_id
    or new.review_note is distinct from old.review_note
    or new.reviewed_at is distinct from old.reviewed_at
    or new.resulting_route_id is distinct from old.resulting_route_id
    or new.submitted_by is distinct from old.submitted_by
  ) then
    raise exception 'review fields are set by platform admins only' using errcode = '42501';
  end if;
  if new.status = 'SUBMITTED' and old.status <> 'SUBMITTED' then
    new.submitted_at := now();
  end if;
  return new;
end $$;
create trigger guard_route_applications before insert or update on public.route_applications
  for each row execute function app_private.guard_route_applications();

-- ---------------------------------------------------------------- audit
create function app_private.write_audit(
  p_action text, p_entity_type text, p_entity_id text, p_operator_id uuid, p_metadata jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_user_id, operator_id, action, entity_type, entity_id, metadata)
  values ((select auth.uid()), p_operator_id, p_action, p_entity_type, p_entity_id,
          coalesce(p_metadata, '{}'::jsonb))
$$;
revoke execute on function app_private.write_audit(text, text, text, uuid, jsonb) from public;

create function app_private.audit_operators() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform app_private.write_audit('operator.created', 'operator', new.id::text, new.id,
      jsonb_build_object('status', new.status));
  elsif new.status is distinct from old.status then
    perform app_private.write_audit('operator.status_changed', 'operator', new.id::text, new.id,
      jsonb_build_object('from', old.status, 'to', new.status));
  elsif new.public_tracking_enabled is distinct from old.public_tracking_enabled then
    perform app_private.write_audit('operator.public_tracking_changed', 'operator', new.id::text,
      new.id, jsonb_build_object('enabled', new.public_tracking_enabled));
  end if;
  return null;
end $$;
create trigger audit_operators after insert or update on public.operators
  for each row execute function app_private.audit_operators();

create function app_private.audit_operator_members() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Skip when the whole operator is being deleted (FK would dangle inside this statement).
    if exists (select 1 from public.operators o where o.id = old.operator_id) then
      perform app_private.write_audit('operator_member.removed', 'operator_member', old.id::text,
        old.operator_id, jsonb_build_object('user_id', old.user_id, 'role', old.role));
    end if;
  elsif tg_op = 'INSERT' then
    perform app_private.write_audit('operator_member.added', 'operator_member', new.id::text,
      new.operator_id,
      jsonb_build_object('user_id', new.user_id, 'role', new.role, 'status', new.status));
  elsif new.role is distinct from old.role or new.status is distinct from old.status then
    perform app_private.write_audit('operator_member.changed', 'operator_member', new.id::text,
      new.operator_id,
      jsonb_build_object('user_id', new.user_id,
        'role_from', old.role, 'role_to', new.role,
        'status_from', old.status, 'status_to', new.status));
  end if;
  return null;
end $$;
create trigger audit_operator_members after insert or update or delete on public.operator_members
  for each row execute function app_private.audit_operator_members();

create function app_private.audit_platform_admins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform app_private.write_audit('platform_admin.revoked', 'platform_admin',
      old.user_id::text, null, '{}'::jsonb);
  else
    perform app_private.write_audit('platform_admin.granted', 'platform_admin',
      new.user_id::text, null, jsonb_build_object('granted_by', new.granted_by));
  end if;
  return null;
end $$;
create trigger audit_platform_admins after insert or delete on public.platform_admins
  for each row execute function app_private.audit_platform_admins();

create function app_private.audit_routes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform app_private.write_audit('route.status_changed', 'route', new.id::text,
      new.operator_id, jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return null;
end $$;
create trigger audit_routes after update on public.routes
  for each row execute function app_private.audit_routes();

create function app_private.audit_route_applications() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform app_private.write_audit('route_application.status_changed', 'route_application',
      new.id::text, new.operator_id, jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return null;
end $$;
create trigger audit_route_applications after update on public.route_applications
  for each row execute function app_private.audit_route_applications();

revoke execute on all functions in schema app_private from public;

-- ---------------------------------------------------------------- public live view
-- The ONLY way a passenger can see a vehicle position. Deliberately a definer-rights view
-- (security_invoker = false): base tables stay unreadable for anon, and this view exposes
-- a minimal column set, and only when ALL of these hold:
--   operator APPROVED + operator.public_tracking_enabled
--   route PUBLISHED
--   trip ACTIVE + trip.public_tracking, and the position belongs to that trip
-- No registration numbers, device ids, driver ids, accuracy or history.
create view public.public_live_vehicles
with (security_invoker = false, security_barrier = true) as
select
  p.vehicle_id,
  v.public_label,
  r.id as route_id,
  d.id as direction_id,
  t.id as trip_id,
  round(p.latitude::numeric, 5)::double precision as latitude,
  round(p.longitude::numeric, 5)::double precision as longitude,
  p.heading_deg,
  p.speed_mps,
  p.recorded_at,
  (p.source = 'SIMULATED' or v.is_demo or r.is_demo) as is_demo
from public.vehicle_latest_positions p
join public.trips t on t.id = p.trip_id and t.vehicle_id = p.vehicle_id
join public.vehicles v on v.id = p.vehicle_id
join public.route_directions d on d.id = t.direction_id
join public.routes r on r.id = d.route_id
join public.operators o on o.id = r.operator_id
where t.status = 'ACTIVE'
  and t.public_tracking
  and r.status = 'PUBLISHED'
  and o.status = 'APPROVED'
  and o.public_tracking_enabled;

revoke all on public.public_live_vehicles from anon, authenticated;
grant select on public.public_live_vehicles to anon, authenticated, service_role;

commit;
