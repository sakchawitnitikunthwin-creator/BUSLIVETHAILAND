-- BUS LIVE THAILAND — Phase 3 setup for an existing project (run ONCE in the SQL Editor).
-- Requires phase1-setup.sql and phase2-setup.sql to have been run already.
-- Everything runs in one transaction: if any statement fails, nothing is changed.
begin;

-- BUS LIVE THAILAND — route, stop, fleet and trip management (Phase 3)
--
-- Tables and tenant RLS already exist (Phase 1). This migration adds the workflow rules:
--   * a route is published only by a platform admin, only on request, and only when every
--     direction has real stops with coordinates;
--   * passenger-facing route data cannot be edited while the route is public;
--   * trips move through a fixed lifecycle and only with the operator's own vehicles,
--     directions and active members.

alter table public.routes
  add column publish_requested_at timestamptz,
  add column publication_note text check (char_length(publication_note) <= 2000);
create index routes_publish_requested_idx on public.routes (publish_requested_at)
  where publish_requested_at is not null;

-- ---------------------------------------------------------------- guards
create or replace function app_private.guard_routes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app_private.is_untrusted_caller() and (
         new.status <> 'DRAFT' or new.is_demo
      or new.publish_requested_at is not null or new.publication_note is not null
    ) then
      raise exception 'new routes must be created as DRAFT' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and new.published_at is null then
      new.published_at := now();
    end if;
    return new;
  end if;

  if app_private.is_untrusted_caller() then
    if new.status is distinct from old.status
       or new.is_demo is distinct from old.is_demo
       or new.published_at is distinct from old.published_at
       or new.publish_requested_at is distinct from old.publish_requested_at
       or new.publication_note is distinct from old.publication_note then
      raise exception 'only a platform admin can change route publication fields'
        using errcode = '42501';
    end if;
    -- What passengers see cannot change without going back through review.
    if old.status <> 'DRAFT' and (
         new.code is distinct from old.code
      or new.name is distinct from old.name
      or new.description is distinct from old.description
      or new.origin_name is distinct from old.origin_name
      or new.destination_name is distinct from old.destination_name
      or new.transport_mode is distinct from old.transport_mode
      or new.province_codes is distinct from old.province_codes
    ) then
      raise exception 'BLT:route_not_draft' using errcode = 'P0001';
    end if;
  end if;
  if new.status = 'PUBLISHED' and old.status <> 'PUBLISHED' then
    new.published_at := now();
  end if;
  return new;
end $$;

-- Device health fields are written by the ingestion pipeline (Phase 4), never by tenants.
create function app_private.guard_gps_devices() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app_private.is_untrusted_caller() then
    if tg_op = 'INSERT' and new.last_seen_at is not null then
      raise exception 'last_seen_at is set by the system' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.last_seen_at is distinct from old.last_seen_at then
      raise exception 'last_seen_at is set by the system' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger guard_gps_devices before insert or update on public.gps_devices
  for each row execute function app_private.guard_gps_devices();

-- Trip lifecycle: SCHEDULED -> ACTIVE -> COMPLETED, or CANCELLED from SCHEDULED/ACTIVE.
-- Facts the trip guard needs regardless of what the caller's RLS lets them read. The guard
-- itself must stay SECURITY INVOKER: is_untrusted_caller() looks at current_user.
create function app_private.trip_refs_issue(
  p_operator_id uuid, p_vehicle_id uuid, p_driver uuid, p_direction_id uuid, p_starting boolean
) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from public.vehicles v
                     where v.id = p_vehicle_id and v.status = 'ACTIVE')
      then 'vehicle_not_active'
    when p_driver is not null and not exists (
           select 1 from public.operator_members m
           where m.operator_id = p_operator_id and m.user_id = p_driver and m.status = 'ACTIVE')
      then 'driver_not_member'
    when p_starting and not exists (
           select 1 from public.route_directions d join public.routes r on r.id = d.route_id
           where d.id = p_direction_id and r.status = 'PUBLISHED')
      then 'route_not_published'
  end
$$;
revoke execute on function app_private.trip_refs_issue(uuid, uuid, uuid, uuid, boolean) from public;
grant execute on function app_private.trip_refs_issue(uuid, uuid, uuid, uuid, boolean)
  to authenticated, service_role;

create function app_private.guard_trips() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_untrusted boolean := app_private.is_untrusted_caller();
  v_issue text;
begin
  if tg_op = 'INSERT' then
    if v_untrusted and (new.status <> 'SCHEDULED' or new.actual_start_at is not null
                        or new.actual_end_at is not null) then
      raise exception 'BLT:invalid_transition' using errcode = 'P0001';
    end if;
    if v_untrusted then
      new.created_by := (select auth.uid());
    end if;
  else
    if v_untrusted and new.created_by is distinct from old.created_by then
      raise exception 'created_by is immutable' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if v_untrusted and not (
           (old.status = 'SCHEDULED' and new.status in ('ACTIVE', 'CANCELLED'))
        or (old.status = 'ACTIVE' and new.status in ('COMPLETED', 'CANCELLED'))
      ) then
        raise exception 'BLT:invalid_transition' using errcode = 'P0001';
      end if;
      if new.status = 'ACTIVE' and new.actual_start_at is null then
        new.actual_start_at := now();
      end if;
      if new.status in ('COMPLETED', 'CANCELLED') and old.status = 'ACTIVE'
         and new.actual_end_at is null then
        new.actual_end_at := now();
      end if;
    elsif v_untrusted and (new.actual_start_at is distinct from old.actual_start_at
                           or new.actual_end_at is distinct from old.actual_end_at) then
      raise exception 'trip timestamps are set by the system' using errcode = '42501';
    end if;
    -- The run itself is fixed once it has started.
    if v_untrusted and old.status <> 'SCHEDULED' and (
         new.vehicle_id is distinct from old.vehicle_id
      or new.direction_id is distinct from old.direction_id
    ) then
      raise exception 'BLT:invalid_transition' using errcode = 'P0001';
    end if;
  end if;

  -- Checked for tenant writes; trusted server-side writers are responsible for their own data.
  if v_untrusted and new.status in ('SCHEDULED', 'ACTIVE') then
    v_issue := app_private.trip_refs_issue(
      new.operator_id, new.vehicle_id, new.driver_user_id, new.direction_id,
      new.status = 'ACTIVE' and (tg_op = 'INSERT' or old.status <> 'ACTIVE'));
    if v_issue is not null then
      raise exception 'BLT:%', v_issue using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger guard_trips before insert or update on public.trips
  for each row execute function app_private.guard_trips();

-- ---------------------------------------------------------------- readiness
-- Why a route cannot be published yet. Empty array = ready. Stops always carry real
-- coordinates (NOT NULL + Thailand bounds on public.stops), so counting them is enough.
create function app_private.route_publication_issues(p_route_id uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(issue order by issue), '{}')
  from (
    select 'no_directions' as issue
    where not exists (select 1 from public.route_directions d where d.route_id = p_route_id)
    union all
    select 'direction_needs_stops'
    where exists (
      select 1 from public.route_directions d
      where d.route_id = p_route_id
        and (select count(*) from public.route_stops rs where rs.direction_id = d.id) < 2)
    union all
    select 'operator_not_approved'
    where not exists (
      select 1 from public.routes r join public.operators o on o.id = r.operator_id
      where r.id = p_route_id and o.status = 'APPROVED')
  ) issues
$$;

-- ---------------------------------------------------------------- stop sequence
-- Replaces the ordered stop list of one direction atomically.
create function public.set_direction_stops(p_direction_id uuid, p_stop_ids uuid[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_dir public.route_directions;
  v_count integer := coalesce(array_length(p_stop_ids, 1), 0);
begin
  perform app_private.require_user();
  select * into v_dir from public.route_directions d where d.id = p_direction_id for update;
  if not found
     or not (app_private.can_manage(v_dir.operator_id, '{OWNER,ADMIN}')
             or app_private.is_platform_admin()) then
    -- Same answer for "missing" and "not yours": do not reveal other tenants' ids.
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;
  if not app_private.is_route_draft(v_dir.route_id) and not app_private.is_platform_admin() then
    raise exception 'BLT:route_not_draft' using errcode = 'P0001';
  end if;
  if v_count > 150 then
    raise exception 'BLT:too_many_stops' using errcode = 'P0001';
  end if;
  -- Every stop must exist and belong to the same operator as the direction.
  if exists (
       select 1 from unnest(p_stop_ids) as s(id)
       where not exists (select 1 from public.stops st
                         where st.id = s.id and st.operator_id = v_dir.operator_id)) then
    raise exception 'BLT:stop_not_found' using errcode = 'P0001';
  end if;
  -- The same stop twice in a row is always a mistake.
  if exists (
       select 1 from unnest(p_stop_ids) with ordinality as a(id, pos)
       join unnest(p_stop_ids) with ordinality as b(id, pos) on b.pos = a.pos + 1
       where a.id = b.id) then
    raise exception 'BLT:duplicate_stop' using errcode = 'P0001';
  end if;

  delete from public.route_stops rs where rs.direction_id = p_direction_id;
  insert into public.route_stops (direction_id, stop_id, operator_id, sequence)
  select p_direction_id, s.id, v_dir.operator_id, s.pos::integer
  from unnest(p_stop_ids) with ordinality as s(id, pos);
  return v_count;
end $$;

-- ---------------------------------------------------------------- publication workflow
create function public.request_route_publication(p_route_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_route public.routes;
begin
  perform app_private.require_user();
  select * into v_route from public.routes r where r.id = p_route_id for update;
  if not found or not app_private.can_manage(v_route.operator_id, '{OWNER,ADMIN}') then
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;
  if v_route.status <> 'DRAFT' then
    raise exception 'BLT:route_not_draft' using errcode = 'P0001';
  end if;
  if array_length(app_private.route_publication_issues(p_route_id), 1) is not null then
    raise exception 'BLT:route_not_ready' using errcode = 'P0001';
  end if;
  update public.routes set publish_requested_at = now(), publication_note = null
  where id = p_route_id;
  perform app_private.write_audit('route.publication_requested', 'route', p_route_id::text,
    v_route.operator_id, '{}'::jsonb);
end $$;

-- The operator may always pull its own route back from the public (to edit it).
create function public.unpublish_route(p_route_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_route public.routes;
begin
  perform app_private.require_user();
  select * into v_route from public.routes r where r.id = p_route_id for update;
  if not found or not app_private.can_manage(v_route.operator_id, '{OWNER,ADMIN}') then
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;
  if v_route.status = 'DRAFT' and v_route.publish_requested_at is not null then
    update public.routes set publish_requested_at = null where id = p_route_id;
    return;
  end if;
  if v_route.status <> 'PUBLISHED' then
    raise exception 'BLT:invalid_transition' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.trips t join public.route_directions d on d.id = t.direction_id
             where d.route_id = p_route_id and t.status = 'ACTIVE') then
    raise exception 'BLT:route_has_active_trips' using errcode = 'P0001';
  end if;
  update public.routes set status = 'DRAFT', publish_requested_at = null where id = p_route_id;
end $$;

create function public.decide_route_publication(
  p_route_id uuid, p_decision text, p_note text default null
) returns public.route_status
language plpgsql security definer set search_path = '' as $$
declare
  v_route public.routes;
  v_note text := app_private.clean(p_note, 2000);
  v_new public.route_status;
begin
  perform app_private.require_user();
  if not app_private.is_platform_admin() then
    raise exception 'BLT:forbidden' using errcode = 'P0001';
  end if;
  select * into v_route from public.routes r where r.id = p_route_id for update;
  if not found then
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;

  if p_decision = 'PUBLISH'
     and ((v_route.status = 'DRAFT' and v_route.publish_requested_at is not null)
          or v_route.status = 'SUSPENDED') then
    if array_length(app_private.route_publication_issues(p_route_id), 1) is not null then
      raise exception 'BLT:route_not_ready' using errcode = 'P0001';
    end if;
    v_new := 'PUBLISHED';
  elsif p_decision = 'RETURN' and v_route.status = 'DRAFT'
        and v_route.publish_requested_at is not null then
    v_new := 'DRAFT';
  elsif p_decision = 'SUSPEND' and v_route.status = 'PUBLISHED' then
    v_new := 'SUSPENDED';
  else
    raise exception 'BLT:invalid_transition' using errcode = 'P0001';
  end if;
  if p_decision in ('RETURN', 'SUSPEND') and v_note is null then
    raise exception 'BLT:note_required' using errcode = 'P0001';
  end if;

  update public.routes
     set status = v_new, publish_requested_at = null, publication_note = v_note
   where id = p_route_id;
  if p_decision = 'RETURN' then
    perform app_private.write_audit('route.publication_returned', 'route', p_route_id::text,
      v_route.operator_id, '{}'::jsonb);
  end if;
  return v_new;
end $$;

-- ---------------------------------------------------------------- grants
revoke execute on function
  app_private.guard_gps_devices(),
  app_private.guard_trips(),
  app_private.route_publication_issues(uuid)
from public;

revoke execute on function
  public.set_direction_stops(uuid, uuid[]),
  public.request_route_publication(uuid),
  public.unpublish_route(uuid),
  public.decide_route_publication(uuid, text, text)
from public, anon;
grant execute on function
  public.set_direction_stops(uuid, uuid[]),
  public.request_route_publication(uuid),
  public.unpublish_route(uuid),
  public.decide_route_publication(uuid, text, text)
to authenticated, service_role;

commit;

-- Tell the API layer about the new columns and functions straight away.
notify pgrst, 'reload schema';
