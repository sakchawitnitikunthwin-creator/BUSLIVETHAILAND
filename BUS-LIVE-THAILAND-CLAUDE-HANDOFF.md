# BUS LIVE THAILAND --- Project Handoff for Claude

> **Purpose:** Use this document as the project brief and implementation
> handoff. Continue by inspecting the existing repository/files first,
> then implement the system incrementally. Do not assume that features
> described as planned are already implemented.

## 1. Product vision

Build **BUS LIVE THAILAND**, a public-facing, nationwide platform for
tracking public-transport vehicles in Thailand.

The platform should allow passengers to: - Find routes by route
number/name, province, operator, origin, or destination. - View
published routes, route directions, stops, and service information. -
See vehicles moving on a live map when authorized GPS data is
available. - Select a stop and view an estimated arrival time (ETA),
where sufficient live and route data exists. - Save favorite
routes/stops and optionally receive arrival notifications in a later
phase. - Use the passenger website without creating an account.

The platform must support many transport operators, routes, vehicles,
and provinces. It must not be hard-coded around Route 80.

### Initial pilot

The first intended pilot route is:

-   **Route:** 80
-   **Name:** บางลี่ -- กรุงเทพฯ
-   **Region:** Thailand
-   **Status:** Pilot candidate only; route geometry, stop list,
    operator details, schedules, and live vehicle data must be verified
    with an authorized source before publication.

Do not invent route stops, schedules, operator identities, vehicle
positions, or ETA values.

## 2. Product and operating decisions

The following decisions were confirmed by the project owner:

  -----------------------------------------------------------------------
  Topic                               Decision
  ----------------------------------- -----------------------------------
  Geographic scope                    Nationwide Thailand

  Platform model                      Multi-tenant

  Operator onboarding                 Operators can register and submit
                                      route applications

  Approval                            Platform administrators must
                                      approve operators and routes before
                                      public listing

  GPS input                           Support both dedicated GPS trackers
                                      and driver smartphones

  Passenger access                    Public, no account required for
                                      basic tracking

  Hosting objective                   Prefer free tiers / zero-cost MVP

  Future scale                        Multiple operators, provinces,
                                      routes, vehicles, and trips
  -----------------------------------------------------------------------

**Important:** The project currently has no confirmed permission or live
GPS access from Route 80 or any operator. Start with clearly labelled
demo/simulated data and authorized test devices. Never attempt to track
vehicles or people without consent and authorization.

## 3. Recommended technology direction

Prefer widely adopted, actively maintained technologies with strong AI
coding-assistant support and generous free-tier options.

### Suggested stack

-   **Language:** TypeScript end-to-end.
-   **Passenger web:** Next.js + React + TypeScript.
-   **Operator/admin web:** Next.js + React + TypeScript (can be a
    shared application with role-based sections).
-   **Backend/API:** Cloudflare Workers using TypeScript. Use a
    framework compatible with Workers, such as Hono, if useful.
-   **Database:** Supabase PostgreSQL.
-   **Geospatial:** PostGIS where available/enabled; otherwise use
    PostgreSQL latitude/longitude with spatial features added
    deliberately.
-   **Authentication:** Supabase Auth.
-   **Authorization:** PostgreSQL Row Level Security (RLS), server-side
    authorization, and explicit tenant scoping.
-   **Realtime:** Supabase Realtime for MVP position updates, subject to
    plan limits and connection behavior.
-   **Map:** Leaflet + OpenStreetMap-compatible tiles.
-   **Validation:** Zod.
-   **ORM/query layer:** Choose one approach after inspecting the
    repository. Prisma may be used if it is compatible with the chosen
    deployment/runtime and migrations. Supabase SQL migrations are also
    acceptable. Avoid maintaining conflicting schema definitions.
-   **Package manager:** pnpm preferred; npm acceptable if the existing
    repository already uses it.
-   **Deployment:** Cloudflare Pages/Workers + Supabase Free plan for
    the initial MVP.

Do not add a separate always-on VPS or a permanently running WebSocket
server unless a later requirement makes it necessary. The initial design
should work with serverless request/response APIs and managed realtime
services.

### Free-tier caveats

Free plans have quotas, sleep/pausing policies, storage and bandwidth
limits, rate limits, and changing terms. Verify current provider
documentation before deployment. Do not promise production-grade uptime
or unlimited scale at zero cost. The system must degrade gracefully if
realtime quotas are exceeded.

OpenStreetMap data is open, but public tile servers have usage policies
and are not an unlimited free tile-hosting service. Select a tile
provider whose terms support the expected traffic; do not bulk-download
or prefetch tiles.

## 4. Multi-tenant domain model

Use a shared database with strict tenant isolation. Every tenant-owned
record must be scoped to an `operator_id` directly or through a parent
relation, and authorization must be enforced in the database and
backend.

### Core entities

1.  **Operator**
    -   Company/transport operator profile.
    -   Legal/business identity fields as appropriate.
    -   Status: `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`.
    -   Public profile fields separated from private verification
        fields.
2.  **OperatorMember**
    -   Links an authenticated user to an operator.
    -   Roles: `OWNER`, `ADMIN`, `DISPATCHER`, `VIEWER`.
    -   Membership status and invitation/approval lifecycle.
3.  **PlatformAdmin**
    -   Platform-wide administrative access.
    -   Must not be represented as an ordinary operator role.
    -   Use secure server-side role assignment; never allow users to
        self-assign this role.
4.  **RouteApplication**
    -   Operator-submitted route proposal.
    -   Includes proposed route details, directions, stops,
        evidence/notes, submitter, review status, reviewer, and
        timestamps.
    -   Status examples: `DRAFT`, `SUBMITTED`, `NEEDS_CHANGES`,
        `APPROVED`, `REJECTED`.
5.  **Route**
    -   Public transport route owned/managed by an operator.
    -   Fields should include stable ID, route code/name, description,
        province/region coverage, transport mode, publication status,
        and operator relation.
    -   Do not assume route code is globally unique; use a stable ID and
        an appropriate uniqueness scope.
6.  **RouteDirection**
    -   Direction such as outbound/inbound or origin/destination.
    -   A route can have multiple directions.
7.  **Stop**
    -   Stop identity, name, coordinates, province, and optional public
        metadata.
    -   Decide whether stops are globally shared entities or
        operator-owned entities. If shared, model a separate route-stop
        association and prevent tenants from modifying shared canonical
        data.
8.  **RouteStop**
    -   Ordered stop membership for a specific direction.
    -   Include sequence number, optional distance/shape progress, and
        stop-level metadata.
    -   Enforce unique sequence per direction.
9.  **Vehicle**
    -   Operator-owned vehicle with fleet number/registration display
        data, vehicle type, capacity (optional), status, and active
        assignment.
    -   Keep sensitive registration/owner data private.
10. **GpsDevice**
    -   Device assigned to a vehicle.
    -   Device type: `DEDICATED_TRACKER` or `DRIVER_PHONE`.
    -   Store credential hashes or secure secret references; never
        expose device secrets to browser clients.
    -   Device status, last-seen timestamp, and assignment history.
11. **Trip**
    -   A specific vehicle's run on a route direction.
    -   Include scheduled/actual start and end, status, vehicle, route
        direction, and operator.
    -   A vehicle can perform many trips over time.
12. **VehiclePosition**
    -   Timestamped GPS sample.
    -   Fields: vehicle/trip/device IDs, latitude, longitude, accuracy,
        speed, heading, recorded_at, received_at, source type.
    -   Index by vehicle and timestamp; define a retention/aggregation
        strategy to control storage.
    -   Validate coordinate ranges and reject implausible/stale samples.
13. **AuditLog**
    -   Records sensitive administrative and tenant-management actions.
    -   Include actor, tenant, action, entity type/ID, timestamp, and
        safe metadata.
    -   Do not store passwords, tokens, or GPS device secrets.
14. **Optional later entities**
    -   FavoriteRoute/FavoriteStop, NotificationSubscription,
        ServiceAlert, OperatorDocument, GtfsFeed, GtfsRealtimeFeed,
        DeviceAssignmentHistory.

### Tenant isolation requirements

-   All operator-owned rows must be tenant-scoped.
-   Use RLS policies for tenant data.
-   Derive tenant membership from authenticated identity and trusted
    membership tables, not client-supplied `operator_id` alone.
-   Platform admin privileges must be enforced server-side and audited.
-   Public passenger endpoints may expose only approved/published route
    information and deliberately limited live-position fields.
-   Never expose private operator documents, user email addresses,
    device credentials, internal audit logs, or raw unrestricted
    position history.
-   Add automated cross-tenant access tests: Tenant A must never read or
    mutate Tenant B's private records.

## 5. GPS ingestion architecture

Support two input methods through one normalized ingestion pipeline.

### A. Dedicated GPS tracker

-   Tracker sends data through its supported protocol, initially HTTP
    webhook/API if possible.
-   If a device only supports TCP or a vendor-specific protocol,
    document that a separate compatible gateway/service may be needed.
    Do not assume Cloudflare Workers can accept every raw TCP protocol.
-   Authenticate each device using a unique credential.
-   Validate device-to-vehicle assignment and operator ownership.
-   Normalize payloads into a common position event.

### B. Driver smartphone

-   Build a driver-facing mobile-friendly web app/PWA for authorized
    drivers.
-   Driver must sign in and explicitly start/stop a trip and location
    sharing.
-   Request browser geolocation permission and clearly explain the
    purpose.
-   Send positions at a configurable interval while the trip is active.
-   Handle permission denial, loss of connectivity, stale samples,
    battery usage, and foreground/background limitations.
-   Do not promise reliable continuous background tracking from an
    iPhone browser. A native app may be needed for dependable background
    location.
-   Provide a visible tracking indicator and a clear stop-sharing
    action.

### Normalized position pipeline

1.  Authenticate source/device.
2.  Resolve active device-to-vehicle assignment.
3.  Validate coordinates, timestamp, accuracy, and payload size.
4.  Reject or quarantine invalid, stale, or impossible movement samples.
5.  Store latest position separately from historical samples if this
    improves query performance.
6.  Publish a limited realtime update for public map subscribers.
7.  Update device/vehicle last-seen state.
8.  Apply rate limits and abuse protection.

Never accept arbitrary unauthenticated GPS writes from the public web
client.

## 6. ETA and map behavior

For MVP: - Display the vehicle's latest valid position and its
last-updated time. - Show stale/offline status if no recent position is
received. - Show route geometry and ordered stops only when verified. -
ETA should be labelled as an estimate, not a guarantee. - Do not
calculate ETA from straight-line distance alone and present it as
reliable. - Start with route progress and distance-to-stop estimates
only when route geometry and recent GPS samples are available. - Improve
later using historical travel times, time-of-day patterns, traffic data,
and map-matching. - If data quality is insufficient, show
"ยังประเมินเวลาถึงไม่ได้" rather than inventing a number.

## 7. Main user experiences

### Passenger website

-   Home page with route search.
-   Province/region and operator filters.
-   Route detail page with direction selector.
-   Map showing route, stops, and authorized live vehicles.
-   Stop detail with estimated arrival when supported.
-   Last-updated timestamp and GPS freshness indicator.
-   Favorites and notifications in a later phase.
-   Responsive mobile-first design; Thai language first, English-ready.

### Operator portal

-   Registration and operator profile submission.
-   Verification status.
-   Invite/manage operator members and roles.
-   Submit route applications.
-   Manage approved routes, directions, stops, vehicles, devices, and
    trips.
-   Monitor fleet map and device health.
-   View operational history allowed by role.

### Platform admin

-   Review/approve/reject/suspend operators.
-   Review route applications and request changes.
-   Manage platform users and roles.
-   View system-wide route/vehicle health with appropriate privacy
    controls.
-   Review audit logs.
-   Manage abuse reports and data-quality issues.

### Driver experience

-   Secure sign-in.
-   Select assigned vehicle/trip.
-   Start trip and start location sharing.
-   Visible GPS status and last upload time.
-   Stop trip and stop location sharing.
-   Clear permission and connectivity guidance.

## 8. API design direction

Use versioned endpoints, for example `/api/v1`.

Suggested public endpoints: - `GET /api/v1/routes` -
`GET /api/v1/routes/:routeId` -
`GET /api/v1/routes/:routeId/directions` -
`GET /api/v1/directions/:directionId/stops` -
`GET /api/v1/routes/:routeId/vehicles/live` -
`GET /api/v1/stops/:stopId/arrivals`

Operator endpoints (authenticated and tenant-authorized): -
`POST /api/v1/operator/applications` -
`POST /api/v1/operator/routes/applications` -
`GET /api/v1/operator/routes` - `POST /api/v1/operator/vehicles` -
`POST /api/v1/operator/devices` - `POST /api/v1/operator/trips` -
`POST /api/v1/driver/trips/:tripId/start` -
`POST /api/v1/driver/trips/:tripId/stop`

Device ingestion endpoint: - `POST /api/v1/gps/positions`

Platform admin endpoints: - `GET /api/v1/admin/operator-applications` -
`POST /api/v1/admin/operators/:operatorId/decision` -
`GET /api/v1/admin/route-applications` -
`POST /api/v1/admin/routes/:routeId/decision`

These are design suggestions, not proof that the endpoints already
exist. Define request/response schemas, validation, authorization, rate
limits, and tests before implementation.

## 9. Security, privacy, and reliability

-   Use HTTPS everywhere.
-   Store secrets only in server-side environment variables or secure
    secret storage.
-   Never expose Supabase service-role keys or GPS device credentials in
    frontend bundles.
-   Enable and test RLS on every tenant/private table.
-   Validate every API input with schemas.
-   Apply rate limits to authentication, route applications, and GPS
    ingestion.
-   Minimize location precision/history exposed publicly.
-   Publish vehicle location only when an authorized active trip is
    running and the operator has enabled public tracking.
-   Define a data retention policy for detailed GPS history.
-   Record admin decisions and sensitive changes in audit logs.
-   Add database backups/export strategy; free plans may have limited
    backup guarantees.
-   Provide graceful degradation when realtime is unavailable: refresh
    latest position periodically and show freshness status.

## 10. Free-hosting deployment plan

Target MVP deployment: - Passenger/operator/admin web: Cloudflare Pages
or Workers deployment compatible with the chosen Next.js setup. - API:
Cloudflare Workers. - Database/auth/realtime: Supabase Free. - Map:
Leaflet with an appropriate tile provider under its usage policy. -
Source control and CI: GitHub.

Before choosing deployment adapters, verify current official docs and
limitations. Avoid assuming every Next.js feature runs unchanged on
Cloudflare. Prefer a compatible Next.js deployment path or a static
frontend plus Workers API if that is simpler and more reliable.

Do not claim "free forever." Document quotas, sleeping/pausing behavior,
egress, realtime connection limits, database size, and upgrade triggers.

## 11. Development roadmap

### Phase 0 --- Repository audit

-   Inspect all files and package manifests.
-   Identify what is actually implemented, what is placeholder, and what
    is missing.
-   Run install, lint, typecheck, tests, and build.
-   Report blockers before rewriting.
-   Preserve useful existing work.

### Phase 1 --- Foundation

-   Set up TypeScript monorepo or clearly separated apps.
-   Configure environment validation.
-   Add database migrations.
-   Implement auth and role model.
-   Implement tenant membership and RLS.
-   Add seed data clearly labelled as demo.

### Phase 2 --- Operator onboarding and approvals

-   Operator registration/application.
-   Admin review workflow.
-   Operator member management.
-   Route application and approval workflow.

### Phase 3 --- Route and fleet management

-   Route/direction/stop/route-stop management.
-   Vehicle and device assignment.
-   Trip lifecycle.
-   Map route editing or import workflow.
-   Validate geographic data.

### Phase 4 --- GPS ingestion

-   Driver phone tracking MVP.
-   Secure GPS device API.
-   Normalized position pipeline.
-   Latest-position storage and history retention.
-   Device health and stale status.

### Phase 5 --- Passenger live map and ETA

-   Public route search.
-   Route detail map.
-   Live vehicle updates.
-   Stop selection and ETA.
-   Clear stale/unknown states.

### Phase 6 --- Production hardening

-   Cross-tenant security tests.
-   Load/rate-limit tests.
-   Monitoring and error reporting.
-   Backup/export and retention.
-   Deployment documentation.
-   Operator onboarding documentation.

## 12. Instructions to the AI developer (Claude)

Work as a senior full-stack engineer and technical lead.

**First, inspect the actual repository and existing project archive. Do
not assume this handoff describes code that is already implemented.**

Then: 1. Summarize the current repository structure and implementation
status. 2. Identify the smallest safe next milestone. 3. Propose a
concise implementation plan. 4. Implement the milestone in the
repository, not just provide sample snippets. 5. Run relevant
formatting, linting, typechecking, tests, and build commands. 6. Fix
errors caused by your changes. 7. Update README and environment example
files. 8. Report changed files, commands run, test results, remaining
blockers, and exact next steps.

Engineering rules: - Use TypeScript for application code unless a
specific tool requires another language. - Prefer stable, well-supported
libraries and current official documentation. - Do not invent APIs,
package versions, provider limits, route data, or GPS capabilities. - Do
not silently replace the selected architecture; explain trade-offs
before major changes. - Keep secrets out of source control. - Implement
authorization and RLS before exposing tenant data. - Use migrations, not
manual undocumented database edits. - Add tests for tenant isolation and
authorization. - Keep demo data visibly marked as demo. - Do not claim a
feature is complete unless it is implemented and tested. - Avoid
unnecessary microservices and premature complexity. - Keep the MVP
deployable on free tiers where practical, while documenting limits
honestly.

## 13. Definition of MVP success

The MVP is ready for a controlled pilot when: - A passenger can browse
approved routes and stops without logging in. - An operator can register
and submit an application. - A platform admin can approve/reject the
operator and route. - An approved operator can create vehicles and
trips. - An authorized driver phone can send location while a trip is
active. - The passenger map can display the latest authorized vehicle
position. - Stale/offline GPS data is clearly indicated. - Tenant A
cannot access Tenant B's private data (verified by automated tests). -
No secrets are exposed in the browser. - The app builds and deploys
successfully using the documented free-tier configuration.

------------------------------------------------------------------------

**Project principle:** Build a trustworthy nationwide transport platform
incrementally. Accuracy, consent, tenant isolation, and transparent GPS
freshness are more important than showing impressive but unverified live
data.
