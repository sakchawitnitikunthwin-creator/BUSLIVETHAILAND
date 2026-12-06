# Security model

## Roles

| Actor              | How it is established                                               | What it can do                                                        |
| ------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Passenger (`anon`) | No account                                                          | Read APPROVED operators, PUBLISHED routes/directions/stops, live view |
| Operator member    | Row in `operator_members` with `status = 'ACTIVE'` for `auth.uid()` | Tenant data of that operator only, limited by role                    |
| Platform admin     | Row in `platform_admins`                                            | Review/approve everything; actions are audited                        |
| `service_role`     | Server-side secret only                                             | Bypasses RLS. **Not used by any code in Phase 1.**                    |

Operator roles: `OWNER` (everything incl. members), `ADMIN` (routes, stops, devices,
applications), `DISPATCHER` (vehicles, trips), `VIEWER` (read-only).

## Rules enforced in the database

- RLS is enabled on **every** table in `public` (asserted by a test).
- Tenant membership is derived from `auth.uid()` + `operator_members`; a client-supplied
  `operator_id` is never trusted. Composite foreign keys `(id, operator_id)` stop a row from
  pointing at another tenant's parent, and `operator_id` is immutable.
- Operators cannot approve themselves or publish routes: `status`, `is_demo`, review fields
  are guarded by triggers and only a platform admin (or server-side code) can change them.
- Directions/stops of a PUBLISHED route are read-only for the operator; changes go back
  through approval.
- `platform_admins` has no INSERT/UPDATE/DELETE grant for browser roles — nobody can
  self-assign. `gps_device_credentials` has no grants and no policies at all.
- Positions and audit logs are read-only for browser roles. GPS writes will only be
  possible through the server-side ingestion pipeline (Phase 4).
- Passengers see vehicles only through the `public_live_vehicles` view: operator APPROVED
  and opted in, route PUBLISHED, trip ACTIVE and opted in. It exposes a public label,
  coordinates rounded to 5 decimals, heading, speed, timestamp and a demo flag — no
  registration number, device, driver or history.

## Granting the first platform admin

There is deliberately no API for this. After the user has signed up, run in the Supabase
SQL editor (as project owner):

`supabase/manual/grant-platform-admin.sql` (edit the e-mail locally; never commit a real one).

The grant is written to `audit_logs` by trigger.

## Onboarding workflows (Phase 2)

Multi-table workflows are `SECURITY DEFINER` functions in `public`, called with the
caller's own JWT. Each one authorises the caller itself from `auth.uid()` and the trusted
membership tables; `anon` has no execute right.

| Function                   | Caller                            | Guarantees                                                                                   |
| -------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------- |
| `register_operator`        | any signed-in user                | Always `PENDING`; caller becomes the only `OWNER`; max 3 unapproved applications per account |
| `resubmit_operator`        | OWNER                             | Only `REJECTED` → `PENDING`                                                                  |
| `decide_operator`          | platform admin                    | Fixed transition table; note required to reject/suspend; audited with the acting admin       |
| `invite_operator_member`   | OWNER of an **approved** operator | Never grants `OWNER`; the e-mail is looked up server-side and never returned                 |
| `respond_to_invitation`    | the invitee only                  | Membership becomes active only by the invitee's own action                                   |
| `list_operator_members`    | members of that operator          | Names for the team; masked e-mail for OWNER/ADMIN only                                       |
| `decide_route_application` | platform admin                    | Only `SUBMITTED`; approval creates a `DRAFT` route, never stops or coordinates               |

Guards added for direct (RLS) writes: tenants cannot insert an already-active member,
activate an invitation on someone's behalf, grant `OWNER`, change `review_note`, or leave an
operator without an active owner.

Known trade-off: inviting by e-mail tells the inviter whether an account exists. This is
limited to owners of approved (vetted) operators and is not available to pending ones.

## Routes, fleet and trips (Phase 3)

| Function / guard            | Caller                   | Guarantees                                                                                                   |
| --------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `set_direction_stops`       | OWNER, ADMIN             | One transaction; `DRAFT` routes only; every stop must belong to the same operator; max 150                   |
| `request_route_publication` | OWNER, ADMIN             | Refused unless every direction has at least two stops and the operator is approved                           |
| `unpublish_route`           | OWNER, ADMIN             | Cancels a request or returns `PUBLISHED` → `DRAFT`; refused while a trip is active on the route              |
| `decide_route_publication`  | platform admin           | Only a requested draft (or a suspended route) can be published; readiness is re-checked; audited             |
| `guard_routes`              | trigger on direct writes | Tenants cannot set status or publication fields, nor edit passenger-facing fields unless `DRAFT`             |
| `guard_trips`               | trigger on direct writes | Created `SCHEDULED` only; fixed transitions; system-set timestamps; active vehicle; published route to start |
| `guard_gps_devices`         | trigger on direct writes | `last_seen_at` is written by the ingestion pipeline only                                                     |

An operator can never publish its own route: `status`, `published_at` and
`publish_requested_at` are only changed inside the functions above. Stops of a public route
cannot be moved or renamed by RLS, so what a platform admin checked is what passengers see.

Coordinates are operator-supplied data. The database and API only reject values outside a
loose Thailand bounding box; correctness is the reviewing admin's responsibility, which is
why the review screen links every stop to a map.

Device secrets (`gps_device_credentials`) are still unreachable from any browser role and no
endpoint issues them yet (Phase 4).

## Secrets

- Browser bundle: only `NEXT_PUBLIC_*` values (API URL, Supabase URL, anon key).
- Worker: `SUPABASE_URL`, `SUPABASE_ANON_KEY`. No service-role key is configured in Phase 1.
- `.env*`, `.dev.vars*` are git-ignored; only `*.example` files are committed.
- Env validation errors log variable **names**, never values.

## Conventions for new tables

Every migration that adds a table must: enable RLS, add explicit grants (default
privileges for `anon`/`authenticated` are revoked), add policies, and add a test in
`supabase/tests`.
