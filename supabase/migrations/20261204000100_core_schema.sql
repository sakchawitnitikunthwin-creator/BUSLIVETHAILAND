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
