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
