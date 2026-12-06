# BUS LIVE THAILAND

Nationwide, multi-tenant platform for tracking public-transport vehicles in Thailand.
Project brief: [`BUS-LIVE-THAILAND-CLAUDE-HANDOFF.md`](./BUS-LIVE-THAILAND-CLAUDE-HANDOFF.md).

> **Status: Phase 1 (foundation).** There is no real operator, route or GPS data in this
> repository. Seed data is fictional and flagged `is_demo`. Route 80 is a pilot candidate
> only and is not seeded.

## Stack

| Layer      | Choice                                                                              |
| ---------- | ----------------------------------------------------------------------------------- |
| Language   | TypeScript everywhere (pnpm workspace)                                              |
| Web        | Next.js (App Router, **static export**) + React, served as Cloudflare static assets |
| API        | Cloudflare Workers + Hono, `/api/v1`                                                |
| Data       | Supabase PostgreSQL, Supabase Auth, SQL migrations as the single schema source      |
| Authz      | PostgreSQL Row Level Security + tenant membership tables                            |
| Validation | Zod (env, requests, and every response leaving the API)                             |

Decisions worth knowing:

- **Static export instead of a Next.js server on Workers.** Simpler and cheaper on the
  free tier; all data comes from the Workers API. Consequence: no per-id static pages, so
  route detail is `/route/?id=<uuid>`.
- **SQL migrations, no ORM** — one schema definition, and RLS lives next to the tables.
- **No PostGIS yet.** Coordinates are `double precision` with range checks; route geometry
  is optional GeoJSON. PostGIS can be enabled deliberately when ETA work needs it.
- **Stops are operator-owned** in the MVP (strict isolation); a shared registry can come later.
- **The Worker holds no service-role key in Phase 1.** It forwards the caller's JWT (or the
  anon key), so RLS is the enforcement point.

## Layout

```
apps/api          Cloudflare Worker (Hono)
apps/web          Next.js static web app + design system
packages/shared   Zod schemas, domain enums, env validation (used by api and web)
supabase/         migrations, demo seed, config, RLS test-suite (supabase/tests)
docs/             SECURITY.md, DESIGN-SYSTEM.md
```

## Getting started

Requirements: Node 22+, pnpm 10, PostgreSQL 16 (for the database tests) or Docker
(for the Supabase CLI).

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars     # fill in Supabase URL + anon key
cp apps/web/.env.example apps/web/.env.local

# Database: either a local Supabase stack …
npx supabase start && npx supabase db reset          # applies migrations + demo seed
# … or a hosted project
npx supabase link --project-ref <ref> && npx supabase db push

pnpm --filter @blt/api dev     # http://127.0.0.1:8787
pnpm --filter @blt/web dev     # http://localhost:3000
```

## Checks

| Command          | What it does                                                          |
| ---------------- | --------------------------------------------------------------------- |
| `pnpm lint`      | ESLint (typescript-eslint, react-hooks)                               |
| `pnpm typecheck` | `tsc --noEmit` in every package                                       |
| `pnpm test`      | Unit tests, API tests, design-rule check, and the migration/RLS suite |
| `pnpm test:db`   | Only the database suite                                               |
| `pnpm build`     | Worker bundle (`wrangler deploy --dry-run`) and Next.js static export |
| `pnpm check`     | All of the above                                                      |

The database suite rebuilds a throw-away database (`blt_test`) on a **local** PostgreSQL:
a small shim for Supabase's `auth` schema and roles, then every migration, then the seed
twice (idempotency). It refuses to run against a non-local host. Configure with
`TEST_PG_ADMIN_URL` (default `postgres://postgres:postgres@127.0.0.1:5432/postgres`).

## API

| Endpoint                                                      | Auth   | Notes                                         |
| ------------------------------------------------------------- | ------ | --------------------------------------------- |
| `GET /api/v1/health`                                          | –      |                                               |
| `GET /api/v1/routes?q=&province=&operator_id=&limit=&offset=` | –      | Published routes of approved operators        |
| `GET /api/v1/routes/:routeId`                                 | –      | Route + directions                            |
| `GET /api/v1/routes/:routeId/directions`                      | –      |                                               |
| `GET /api/v1/directions/:directionId/stops`                   | –      | Ordered stops                                 |
| `GET /api/v1/routes/:routeId/vehicles/live`                   | –      | Latest authorised positions + freshness label |
| `GET /api/v1/me`                                              | Bearer | Profile, memberships, platform-admin flag     |

### Operator onboarding and approvals (Phase 2)

All of these need a Supabase access token (`Authorization: Bearer …`). `:operatorId` only
selects a tenant — access is decided by RLS and by SQL workflow functions that check the
caller's real membership.

| Endpoint                                                         | Who                    | Notes                                        |
| ---------------------------------------------------------------- | ---------------------- | -------------------------------------------- |
| `PATCH /api/v1/me`                                               | any user               | Display name                                 |
| `POST /api/v1/me/invitations/:operatorId/respond`                | invitee                | Accept / decline                             |
| `POST /api/v1/operator/applications`                             | any user               | Register an operator (starts `PENDING`)      |
| `GET / PATCH /api/v1/operators/:operatorId`                      | members / OWNER, ADMIN | Profile and private verification details     |
| `POST /api/v1/operators/:operatorId/resubmit`                    | OWNER                  | `REJECTED` → `PENDING`                       |
| `GET / POST /api/v1/operators/:operatorId/members`               | members / OWNER        | Directory (masked e-mail) / invite by e-mail |
| `PATCH / DELETE /api/v1/operators/:operatorId/members/:memberId` | OWNER                  | Role, suspend, remove                        |
| `GET /api/v1/operators/:operatorId/routes`                       | members                | Routes in any status                         |
| `GET / POST /api/v1/operators/:operatorId/route-applications`    | members / OWNER, ADMIN |                                              |
| `PATCH / DELETE …/route-applications/:id`, `POST …/:id/submit`   | OWNER, ADMIN           | Only `DRAFT` / `NEEDS_CHANGES`               |
| `GET /api/v1/admin/operators?status=`                            | platform admin         | With private details                         |
| `POST /api/v1/admin/operators/:operatorId/decision`              | platform admin         | `APPROVE` / `REJECT` / `SUSPEND`             |
| `GET /api/v1/admin/route-applications?status=`                   | platform admin         | Drafts are never listed                      |
| `POST /api/v1/admin/route-applications/:id/decision`             | platform admin         | `APPROVE` / `REJECT` / `REQUEST_CHANGES`     |
| `GET /api/v1/admin/audit-logs`                                   | platform admin         | Latest 100 entries                           |

Approving a route application creates the route as `DRAFT` with its directions. It does
**not** create stops: a proposal carries stop names only and coordinates are never
invented. Publishing happens after verified stop data exists (Phase 3).

Business-rule failures return `409` (or `400`/`403`/`404`) with a stable `error.key`
such as `route_code_taken`; the web app translates the key.

To apply Phase 2 to an existing Supabase project, run `supabase/manual/phase2-setup.sql`
once in the SQL Editor, then grant the first platform admin with
`supabase/manual/grant-platform-admin.sql`.

### Routes, stops, fleet and trips (Phase 3)

| Endpoint                                                                        | Who                                | Notes                                                        |
| ------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| `GET / PATCH /api/v1/operators/:id/routes/:routeId`                             | members / OWNER, ADMIN             | Detail with ordered stops and readiness issues; edit `DRAFT` |
| `POST …/routes/:routeId/request-publication`, `…/unpublish`                     | OWNER, ADMIN                       | Ask the platform to publish / take a route back to `DRAFT`   |
| `GET /api/v1/operators/:id/directions`                                          | members                            | Every direction, for pickers                                 |
| `POST …/routes/:routeId/directions`, `PATCH / DELETE …/directions/:directionId` | OWNER, ADMIN                       | `DRAFT` routes only, max 4 directions                        |
| `PUT /api/v1/operators/:id/directions/:directionId/stops`                       | OWNER, ADMIN                       | Replaces the ordered stop list atomically (max 150)          |
| `GET / POST /api/v1/operators/:id/stops`, `PATCH / DELETE …/:stopId`            | members / OWNER, ADMIN             | Coordinates must be inside the Thailand bounding box         |
| `GET / POST /api/v1/operators/:id/vehicles`, `PATCH / DELETE …/:itemId`         | members / OWNER, ADMIN, DISPATCHER |                                                              |
| `GET / POST /api/v1/operators/:id/devices`, `PATCH / DELETE …/:itemId`          | members / OWNER, ADMIN             | Registration and vehicle assignment only; no credentials     |
| `GET / POST /api/v1/operators/:id/trips`                                        | members / OWNER, ADMIN, DISPATCHER | Always created `SCHEDULED`                                   |
| `POST …/trips/:tripId/start` · `complete` · `cancel`, `DELETE …/trips/:tripId`  | OWNER, ADMIN, DISPATCHER           | Start needs a `PUBLISHED` route and a free, active vehicle   |
| `GET /api/v1/admin/routes?view=`                                                | platform admin                     | `REQUESTED` (default) / `PUBLISHED` / `SUSPENDED` / `DRAFT`  |
| `POST /api/v1/admin/routes/:routeId/decision`                                   | platform admin                     | `PUBLISH` / `RETURN` / `SUSPEND`                             |

Publication is a two-step, human-checked flow: the operator adds stops with real
coordinates (typed, pasted from a map app, or read from the device they are holding at the
stop), orders them per direction and requests publication; a platform admin opens each
coordinate on a map and publishes or returns the route with a note. The system only
range-checks coordinates against a Thailand bounding box — it never geocodes, estimates
or generates them. A published route is frozen for its operator until they unpublish it.

Starting a trip does not make a vehicle appear on the public map yet: positions only come
from GPS ingestion (Phase 4).

To apply Phase 3 to an existing Supabase project, run `supabase/manual/phase3-setup.sql`
once in the SQL Editor **before** deploying this version.

GPS freshness: `ONLINE` ≤ 60 s, `STALE` ≤ 5 min, otherwise `OFFLINE`. No ETA is computed
yet; the UI says "ยังประเมินเวลาถึงไม่ได้".

## Deployment (free tier)

One Cloudflare Worker (`wrangler.jsonc` at the repo root) serves the static web app and
the API on the same origin: `/api/*` goes to Hono, everything else is a static file.

1. **Supabase**: apply the migrations (`supabase db push`, or paste
   `supabase/manual/phase1-setup.sql` into the SQL Editor once).
2. **Cloudflare**: connect this repository in _Workers & Pages_ (Workers Builds) with the
   default deploy command `npx wrangler deploy`, or run `pnpm deploy` locally. The deploy
   runs the web build itself; nothing has to be configured in the dashboard.

The Supabase URL and publishable key live in `wrangler.jsonc` and
`apps/web/.env.production`. They are public by design (they ship in the browser bundle);
RLS protects the data. To point at another project, change them in those two files.
`pnpm preview` runs the same Worker locally. For separate web/API origins, set
`NEXT_PUBLIC_API_BASE_URL` and `ALLOWED_ORIGINS`.

Free-tier caveats — verify the providers' current documentation before relying on any of
this; nothing here is "free forever":

- Supabase free projects are paused after a period of inactivity and have limits on
  database size, egress, auth users and realtime connections; backups are limited.
- Cloudflare Workers free plan has daily request and per-request CPU limits.
- Rate limiting is not implemented yet (planned with GPS ingestion in Phase 4).
- Public OpenStreetMap tile servers are not a free unlimited tile host; a tile provider
  must be chosen before the map ships (Phase 5).

## Not implemented yet

Ownership transfer and e-mail notifications for invitations/decisions, driver assignment
and route geometry (line) import, a map-based stop picker (Phase 5),
GPS ingestion, device credentials and the driver PWA (Phase 4), the Leaflet live map, realtime updates and ETA
(Phase 5), rate limiting, monitoring and retention jobs (Phase 6). The database schema and
RLS for those entities already exist and are tested.

See [`docs/SECURITY.md`](./docs/SECURITY.md) and [`docs/DESIGN-SYSTEM.md`](./docs/DESIGN-SYSTEM.md).
