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
