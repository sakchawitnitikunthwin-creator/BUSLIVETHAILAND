# Design system

Applies to every surface: passenger web, operator portal, platform admin, driver UI,
authentication, and all future pages.

## Tokens — `apps/web/src/styles/tokens.css`

| Token                     | Value                                           | Use                          |
| ------------------------- | ----------------------------------------------- | ---------------------------- |
| `--color-primary`         | `#2563EB`                                       | Primary actions, route code  |
| `--color-secondary`       | `#38BDF8`                                       | Focus ring, info accents     |
| `--color-bg`              | `#FFFFFF`                                       | Page and card background     |
| `--color-surface`         | `#F8FAFC`                                       | Dashboard canvas, table head |
| `--color-border`          | `#E2E8F0`                                       | Borders, skeleton blocks     |
| `--color-text`            | `#0F172A`                                       | Primary text                 |
| `--color-text-muted`      | `#64748B`                                       | Secondary text               |
| success / warning / error | `#15803D` / `#B45309` / `#B91C1C` on soft tints | Status only                  |

Spacing is a 4px scale (`--space-*`), radii `--radius-sm|md|lg|full`, one light shadow for
cards and one for dialogs, 44px minimum control height.

## Hard rules (checked by `pnpm --filter @blt/web test`, which runs in CI)

- No gradients of any kind (CSS, text, SVG). No backdrop blur / glass effects.
- No colour literals outside `tokens.css`.
- No loading spinners — content loading always uses skeletons.

## Components — `apps/web/src/components`

- `ui/primitives.tsx`: `Button`, `ButtonLink`, `TextField`, `SearchField`, `Card`,
  `CardHeader`, `StatCard`, `Badge`, `Table`
- `ui/modal.tsx`: `Modal` (native `<dialog>`)
- `ui/states.tsx`: `AsyncView`, `EmptyState`, `ErrorState`, `RefreshStatus`
- `ui/skeletons.tsx`: `Skeleton`, `SkeletonRegion`, `CardSkeleton`, `StatCardSkeleton`,
  `TableSkeleton`, `ListSkeleton`, `ProfileSkeleton`, `ChartSkeleton`, `RouteSkeleton`,
  `RouteListSkeleton`, `VehicleSkeleton`, `DashboardSkeleton`, `PageSkeleton`
- `layout/`: `SiteLayout` (passenger/auth chrome), `DashboardShell` (sidebar + top bar for
  operator/admin/driver; drawer below 1024px)
- `domain/badges.tsx`: `FreshnessBadge` (ONLINE / STALE / OFFLINE), `OperatorStatusBadge`,
  `DemoBadge`

## Async content contract

All data fetching goes through `useAsync` + `AsyncView`:

| State              | What is rendered                                                                       |
| ------------------ | -------------------------------------------------------------------------------------- |
| loading            | A skeleton with the same structure/size as the content (required prop)                 |
| error              | `ErrorState` with retry — a failed request never leaves a skeleton up                  |
| success, no data   | `EmptyState`                                                                           |
| success            | Content                                                                                |
| background refetch | Last good content stays; `RefreshStatus` shows progress/failure in a fixed-height slot |

Skeletons use a flat colour with an opacity pulse, disabled under
`prefers-reduced-motion`. Layout shift is prevented by matching dimensions, reserved slots
and `scrollbar-gutter: stable`.

## Map (Phase 5)

Tokens are reserved: `--map-vehicle` (blue) and `--map-stop` (dark outline on white) so
vehicle and stop markers stay distinct. The same marker styles are already used in the
stop list and live-vehicle panel.

## Visual layer v2 — transit signage

- **Font:** IBM Plex Sans Thai, self-hosted through `@fontsource/ibm-plex-sans-thai` (no third-party font requests).
- **Motif:** route lines, stop dots and route-number plates. `RouteArt` is a decorative, unlabeled diagram (`aria-hidden`); it must never carry real-looking labels, numbers or positions.
- **New tokens:** `--color-primary-tint`, `--color-secondary-soft`, `--color-navy` (+ `on-navy` variants), `--text-display`, `--weight-heavy`, `--radius-xl`.
- **New building blocks:** `.hero`, `.section` / `.section-head` / `.eyebrow`, `.feature`, `.steps`, `.cta-band`, `.route-card` + `.od`, `.route-hero`, `.timeline`, `.auth` split layout, `.stat` with `.icon-chip`, navy `.site-footer`.
- Still flat colour only: no gradients, no blur, one light shadow. `scripts/check-design-rules.mjs` enforces this.

## Motion

All motion lives in the "motion layer" at the end of `globals.css` and in `components/ui/motion.tsx`.

- Only `opacity`, `transform`, `offset-distance` and stroke offsets animate, so motion never shifts layout.
- The resting state of every element is fully visible. `Reveal` hides an element only after its script has run and only if it is below the fold; `CountUp` always ends on the exact value and exposes the real value to screen readers.
- `prefers-reduced-motion: reduce` disables every animation and transition globally.
- Inventory: hero entrance, line drawing and a vehicle travelling the decorative diagram, pulsing "live" indicators (ONLINE badge and vehicle marker only), scroll reveal with stagger, list/grid arrival, button press, arrow nudge, icon-chip lift, nav underline.
