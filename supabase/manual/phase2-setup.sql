-- BUS LIVE THAILAND — Phase 2 setup for an existing project (run ONCE in the SQL Editor).
-- Requires supabase/manual/phase1-setup.sql to have been run already.
-- Everything runs in one transaction: if any statement fails, nothing is changed.
begin;

-- BUS LIVE THAILAND — operator onboarding and approval workflows (Phase 2)
--
-- The API Worker holds no service-role key. Multi-table workflows therefore run as
-- SECURITY DEFINER functions that are called with the *caller's* JWT and authorise the
-- caller themselves (auth.uid() + trusted membership tables), never a client-supplied role.
--
-- Business-rule failures raise SQLSTATE P0001 with a message 'BLT:<key>'; the API maps the
-- key to an HTTP status and the web app to a translated message.

-- ---------------------------------------------------------------- extra guards
-- The review note is written by platform admins only (owners may read it).
create function app_private.guard_operator_private_details() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app_private.is_untrusted_caller() and new.review_note is distinct from old.review_note then
    raise exception 'review note is set by platform admins only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_operator_private_details before update on public.operator_private_details
  for each row execute function app_private.guard_operator_private_details();

-- Membership rows written directly by tenants (through RLS) can only invite, never grant
-- ownership or activate someone without their consent.
create function app_private.guard_operator_members() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app_private.is_untrusted_caller() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status <> 'INVITED' or new.role = 'OWNER'
       or new.invited_by is distinct from (select auth.uid()) then
      raise exception 'members must be invited' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.user_id is distinct from old.user_id
     or new.invited_by is distinct from old.invited_by
     or (new.role = 'OWNER' and old.role <> 'OWNER')
     or (old.status = 'INVITED' and new.status = 'ACTIVE') then
    raise exception 'this membership change is not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger guard_operator_members before insert or update on public.operator_members
  for each row execute function app_private.guard_operator_members();

-- An operator can never be left without an active owner.
create function app_private.guard_last_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'OWNER' and old.status = 'ACTIVE'
     and (tg_op = 'DELETE' or new.role <> 'OWNER' or new.status <> 'ACTIVE')
     and exists (select 1 from public.operators o where o.id = old.operator_id)
     and not exists (
       select 1 from public.operator_members m
       where m.operator_id = old.operator_id and m.role = 'OWNER' and m.status = 'ACTIVE'
     ) then
    raise exception 'BLT:last_owner' using errcode = 'P0001';
  end if;
  return null;
end $$;
create trigger guard_last_owner after update or delete on public.operator_members
  for each row execute function app_private.guard_last_owner();

create function app_private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'BLT:unauthenticated' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

create function app_private.clean(p text, p_max integer) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(btrim(p), p_max), '')
$$;

-- ---------------------------------------------------------------- operator registration
create function public.register_operator(
  p_display_name text,
  p_legal_name text,
  p_business_registration_number text,
  p_contact_name text,
  p_contact_email text,
  p_contact_phone text,
  p_address text default null,
  p_description text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_user();
  v_id uuid := gen_random_uuid();
begin
  if app_private.clean(p_display_name, 200) is null
     or app_private.clean(p_legal_name, 300) is null
     or app_private.clean(p_contact_name, 200) is null
     or app_private.clean(p_contact_phone, 40) is null
     or app_private.clean(p_contact_email, 320) !~ '^\S+@\S+\.\S+$' then
    raise exception 'BLT:invalid_input' using errcode = 'P0001';
  end if;
  -- Throttle: an account can hold only a few unapproved applications at a time.
  if (select count(*) from public.operators o
      where o.created_by = v_uid and o.status in ('PENDING', 'REJECTED')) >= 3 then
    raise exception 'BLT:too_many_pending' using errcode = 'P0001';
  end if;

  insert into public.operators (id, slug, display_name, description, status, created_by)
  values (v_id, 'op-' || substr(replace(v_id::text, '-', ''), 1, 16),
          app_private.clean(p_display_name, 200), app_private.clean(p_description, 2000),
          'PENDING', v_uid);
  insert into public.operator_private_details
    (operator_id, legal_name, business_registration_number, contact_name, contact_email,
     contact_phone, address)
  values (v_id, app_private.clean(p_legal_name, 300),
          app_private.clean(p_business_registration_number, 60),
          app_private.clean(p_contact_name, 200), lower(app_private.clean(p_contact_email, 320)),
          app_private.clean(p_contact_phone, 40), app_private.clean(p_address, 1000));
  insert into public.operator_members (operator_id, user_id, role, status)
  values (v_id, v_uid, 'OWNER', 'ACTIVE');
  return v_id;
end $$;

-- A rejected applicant fixes their details and asks for another review.
create function public.resubmit_operator(p_operator_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_user();
  if not app_private.has_operator_role(p_operator_id, '{OWNER}') then
    raise exception 'BLT:forbidden' using errcode = 'P0001';
  end if;
  update public.operators set status = 'PENDING'
  where id = p_operator_id and status = 'REJECTED';
  if not found then
    raise exception 'BLT:invalid_transition' using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------- admin: operator decision
create function public.decide_operator(p_operator_id uuid, p_decision text, p_note text default null)
returns public.operator_status
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.operator_status;
  v_new public.operator_status;
  v_note text := app_private.clean(p_note, 2000);
begin
  perform app_private.require_user();
  if not app_private.is_platform_admin() then
    raise exception 'BLT:forbidden' using errcode = 'P0001';
  end if;
  select o.status into v_old from public.operators o where o.id = p_operator_id for update;
  if not found then
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;

  v_new := case
    when p_decision = 'APPROVE' and v_old in ('PENDING', 'REJECTED', 'SUSPENDED') then 'APPROVED'
    when p_decision = 'REJECT' and v_old = 'PENDING' then 'REJECTED'
    when p_decision = 'SUSPEND' and v_old = 'APPROVED' then 'SUSPENDED'
  end;
  if v_new is null then
    raise exception 'BLT:invalid_transition' using errcode = 'P0001';
  end if;
  if p_decision in ('REJECT', 'SUSPEND') and v_note is null then
    raise exception 'BLT:note_required' using errcode = 'P0001';
  end if;

  update public.operators set status = v_new where id = p_operator_id;
  insert into public.operator_private_details (operator_id, review_note)
  values (p_operator_id, v_note)
  on conflict (operator_id) do update set review_note = excluded.review_note;
  return v_new;
end $$;

-- ---------------------------------------------------------------- members
-- Inviting by e-mail confirms that an account exists, so only owners of an APPROVED
-- (vetted) operator may do it. The e-mail itself is never returned.
create function public.invite_operator_member(
  p_operator_id uuid, p_email text, p_role public.member_role
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_user();
  v_user uuid;
  v_member public.operator_members;
begin
  if not (app_private.can_manage(p_operator_id, '{OWNER}') or app_private.is_platform_admin()) then
    raise exception 'BLT:forbidden' using errcode = 'P0001';
  end if;
  if p_role = 'OWNER' then
    raise exception 'BLT:invalid_role' using errcode = 'P0001';
  end if;
  if (select count(*) from public.operator_members m
      where m.operator_id = p_operator_id and m.status <> 'REMOVED') >= 50 then
    raise exception 'BLT:member_limit' using errcode = 'P0001';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then
    raise exception 'BLT:user_not_found' using errcode = 'P0001';
  end if;

  select * into v_member from public.operator_members m
  where m.operator_id = p_operator_id and m.user_id = v_user;
  if found then
    if v_member.status <> 'REMOVED' then
      raise exception 'BLT:already_member' using errcode = 'P0001';
    end if;
    update public.operator_members
       set status = 'INVITED', role = p_role, invited_by = v_uid
     where id = v_member.id;
    return v_member.id;
  end if;
  insert into public.operator_members (operator_id, user_id, role, status, invited_by)
  values (p_operator_id, v_user, p_role, 'INVITED', v_uid)
  returning * into v_member;
  return v_member.id;
end $$;

create function public.respond_to_invitation(p_operator_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_user();
begin
  if p_accept then
    update public.operator_members set status = 'ACTIVE'
    where operator_id = p_operator_id and user_id = v_uid and status = 'INVITED';
  else
    delete from public.operator_members
    where operator_id = p_operator_id and user_id = v_uid and status = 'INVITED';
  end if;
  if not found then
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;
end $$;

-- Member directory for the operator's own team. Names for everyone on the team; a masked
-- e-mail only for owners/admins (who need to tell invitations apart). Never the full e-mail.
create function public.list_operator_members(p_operator_id uuid)
returns table (
  id uuid, user_id uuid, role public.member_role, status public.member_status,
  display_name text, masked_email text, created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_privileged boolean;
begin
  perform app_private.require_user();
  if not (app_private.is_operator_member(p_operator_id) or app_private.is_platform_admin()) then
    raise exception 'BLT:forbidden' using errcode = 'P0001';
  end if;
  v_privileged := app_private.has_operator_role(p_operator_id, '{OWNER,ADMIN}')
                  or app_private.is_platform_admin();
  return query
    select m.id, m.user_id, m.role, m.status, p.display_name,
           case when v_privileged and u.email is not null
                then left(split_part(u.email, '@', 1), 2) || '***@' || split_part(u.email, '@', 2)
           end,
           m.created_at
    from public.operator_members m
    left join public.profiles p on p.id = m.user_id
    left join auth.users u on u.id = m.user_id
    where m.operator_id = p_operator_id and m.status <> 'REMOVED'
    order by m.created_at;
end $$;

-- ---------------------------------------------------------------- admin: route application
-- Approval creates the route as DRAFT with its directions. Stops are NOT created here:
-- a proposal carries stop names only, and coordinates are never invented. The operator
-- completes verified stop data (Phase 3) before a platform admin publishes the route.
create function public.decide_route_application(
  p_application_id uuid, p_decision text, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_user();
  v_app public.route_applications;
  v_note text := app_private.clean(p_note, 2000);
  v_route uuid;
  v_dir record;
begin
  if not app_private.is_platform_admin() then
    raise exception 'BLT:forbidden' using errcode = 'P0001';
  end if;
  select * into v_app from public.route_applications a where a.id = p_application_id for update;
  if not found then
    raise exception 'BLT:not_found' using errcode = 'P0001';
  end if;
  if v_app.status <> 'SUBMITTED' or p_decision not in ('APPROVE', 'REJECT', 'REQUEST_CHANGES') then
    raise exception 'BLT:invalid_transition' using errcode = 'P0001';
  end if;
  if p_decision <> 'APPROVE' and v_note is null then
    raise exception 'BLT:note_required' using errcode = 'P0001';
  end if;

  if p_decision = 'APPROVE' then
    if not exists (select 1 from public.operators o
                   where o.id = v_app.operator_id and o.status = 'APPROVED') then
      raise exception 'BLT:operator_not_approved' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.routes r
               where r.operator_id = v_app.operator_id and r.code = v_app.route_code) then
      raise exception 'BLT:route_code_taken' using errcode = 'P0001';
    end if;
    insert into public.routes
      (operator_id, code, name, description, origin_name, destination_name, transport_mode,
       province_codes, status, created_by)
    values
      (v_app.operator_id, v_app.route_code, v_app.route_name,
       app_private.clean(v_app.proposal ->> 'description', 2000),
       app_private.clean(v_app.proposal ->> 'origin_name', 200),
       app_private.clean(v_app.proposal ->> 'destination_name', 200),
       v_app.transport_mode, v_app.province_codes, 'DRAFT', v_app.submitted_by)
    returning id into v_route;

    if jsonb_typeof(v_app.proposal -> 'directions') = 'array' then
      for v_dir in
        select d.value as item, d.ordinality as pos
        from jsonb_array_elements(v_app.proposal -> 'directions') with ordinality as d
        where d.ordinality <= 4
      loop
        if v_dir.item ->> 'direction_type' in ('OUTBOUND', 'INBOUND', 'LOOP')
           and app_private.clean(v_dir.item ->> 'name', 200) is not null then
          insert into public.route_directions
            (route_id, operator_id, direction_type, name, sort_order)
          values
            (v_route, v_app.operator_id,
             (v_dir.item ->> 'direction_type')::public.direction_type,
             app_private.clean(v_dir.item ->> 'name', 200), v_dir.pos::integer);
        end if;
      end loop;
    end if;
  end if;

  update public.route_applications
     set status = case p_decision
                    when 'APPROVE' then 'APPROVED'
                    when 'REJECT' then 'REJECTED'
                    else 'NEEDS_CHANGES'
                  end::public.route_application_status,
         reviewer_id = v_uid, review_note = v_note, reviewed_at = now(),
         resulting_route_id = v_route
   where id = p_application_id;
  return v_route;
end $$;

-- ---------------------------------------------------------------- grants
revoke execute on function
  app_private.guard_operator_private_details(),
  app_private.guard_operator_members(),
  app_private.guard_last_owner(),
  app_private.require_user(),
  app_private.clean(text, integer)
from public;
grant execute on function app_private.require_user(), app_private.clean(text, integer)
  to authenticated, service_role;

revoke execute on function
  public.register_operator(text, text, text, text, text, text, text, text),
  public.resubmit_operator(uuid),
  public.decide_operator(uuid, text, text),
  public.invite_operator_member(uuid, text, public.member_role),
  public.respond_to_invitation(uuid, boolean),
  public.list_operator_members(uuid),
  public.decide_route_application(uuid, text, text)
from public, anon;
grant execute on function
  public.register_operator(text, text, text, text, text, text, text, text),
  public.resubmit_operator(uuid),
  public.decide_operator(uuid, text, text),
  public.invite_operator_member(uuid, text, public.member_role),
  public.respond_to_invitation(uuid, boolean),
  public.list_operator_members(uuid),
  public.decide_route_application(uuid, text, text)
to authenticated, service_role;

commit;

-- Tell the API layer about the new functions straight away.
notify pgrst, 'reload schema';
