"use client";

import { Uuid, type PublicDirection, type RouteDetailResponse } from "@blt/shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { DemoBadge, FreshnessBadge } from "@/components/domain/badges";
import { routeEndpoints } from "@/components/domain/route-card";
import { ArrowRightIcon, BusIcon } from "@/components/ui/icons";
import { Badge, ButtonLink, Card, CardHeader } from "@/components/ui/primitives";
import { ListSkeleton, Skeleton, VehicleSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState, ErrorState, RefreshStatus } from "@/components/ui/states";
import { api, ApiError } from "@/lib/api";
import { formatTime, t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

const LIVE_REFRESH_MS = 15_000;

const NotFoundCard = () => (
  <div className="container detail-body detail-body--state">
    <div className="card">
      <EmptyState
        title={t.route.notFoundTitle}
        body={t.route.notFoundBody}
        action={<ButtonLink href="/">{t.route.backToSearch}</ButtonLink>}
      />
    </div>
  </div>
);

function HeaderSkeleton() {
  return (
    <div className="route-hero">
      <div className="container route-hero__inner">
        <Skeleton
          variant="text"
          width="9rem"
          style={{ fontSize: "var(--text-sm)", minHeight: "2rem" }}
        />
        <div className="route-hero__main">
          <Skeleton
            width="4.5rem"
            height="3.25rem"
            style={{ flex: "none", borderRadius: "var(--radius-md)" }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <Skeleton variant="text" width="60%" style={{ fontSize: "var(--text-2xl)" }} />
            <Skeleton variant="text" width="45%" />
          </div>
        </div>
        <div className="row">
          <Skeleton width="4.5rem" height="1.5rem" style={{ borderRadius: "var(--radius-full)" }} />
          <Skeleton width="9rem" height="1.5rem" style={{ borderRadius: "var(--radius-full)" }} />
        </div>
      </div>
    </div>
  );
}

const StopsCardSkeleton = () => (
  <div className="card card--flush">
    <div className="card__header">
      <Skeleton variant="text" width="6rem" style={{ fontSize: "var(--text-lg)" }} />
    </div>
    <ListSkeleton rows={5} />
  </div>
);

const LiveCardSkeleton = () => (
  <div className="card card--flush">
    <div className="card__header">
      <Skeleton variant="text" width="10rem" style={{ fontSize: "var(--text-lg)" }} />
    </div>
    <VehicleSkeleton rows={2} />
  </div>
);

export function RouteDetailSkeleton() {
  return (
    <>
      <HeaderSkeleton />
      <div className="container detail-body detail-body--state">
        <Skeleton
          width="8rem"
          height="var(--control-height)"
          style={{ borderRadius: "var(--radius-full)" }}
        />
        <div className="grid grid--detail">
          <StopsCardSkeleton />
          <LiveCardSkeleton />
        </div>
      </div>
    </>
  );
}

export function RouteDetail() {
  const id = useSearchParams().get("id") ?? "";
  const valid = Uuid.safeParse(id).success;
  const { state, retry } = useAsync((signal) => api.getRoute(id, signal), [id], { enabled: valid });

  if (!valid) return <NotFoundCard />;
  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={<RouteDetailSkeleton />}
      renderError={(error) =>
        error instanceof ApiError && error.kind === "not_found" ? (
          <NotFoundCard />
        ) : (
          <div className="container detail-body detail-body--state">
            <div className="card">
              <ErrorState error={error} onRetry={retry} />
            </div>
          </div>
        )
      }
    >
      {(data) => <RouteContent key={data.route.id} data={data} />}
    </AsyncView>
  );
}

function RouteContent({ data }: { data: RouteDetailResponse }) {
  const { route, directions } = data;
  const [directionId, setDirectionId] = useState(directions[0]?.id ?? null);
  const direction = directions.find((d) => d.id === directionId) ?? null;

  return (
    <>
      <div className="route-hero">
        <div className="container route-hero__inner">
          <Link className="back-link" href="/">
            <ArrowRightIcon />
            {t.route.backToSearch}
          </Link>
          <div className="route-hero__main">
            <span className="route-code route-code--lg">{route.code}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1>{route.name}</h1>
              {routeEndpoints(route) && <p className="muted">{routeEndpoints(route)}</p>}
            </div>
          </div>
          <div className="row">
            <Badge tone="primary">{t.mode[route.transport_mode]}</Badge>
            <Badge>
              {t.route.operator}: {route.operator.display_name}
            </Badge>
            {route.is_demo && <DemoBadge />}
          </div>
        </div>
      </div>

      <div className="container detail-body appear">
        {route.is_demo && <p className="notice notice--warning">{t.demoExplain}</p>}
        {directions.length === 0 ? (
          <div className="card">
            <EmptyState title={t.route.directionsEmptyTitle} />
          </div>
        ) : (
          <div className="tabs" role="tablist" aria-label={t.route.directions}>
            {directions.map((d) => (
              <button
                key={d.id}
                role="tab"
                type="button"
                className="tab"
                aria-selected={d.id === directionId}
                onClick={() => setDirectionId(d.id)}
              >
                {d.name}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid--detail">
          {direction && <StopsCard direction={direction} />}
          <div className="sticky-panel">
            <LiveVehiclesCard routeId={route.id} directionId={directionId} />
          </div>
        </div>
      </div>
    </>
  );
}

function StopsCard({ direction }: { direction: PublicDirection }) {
  const { state, retry } = useAsync(
    (signal) => api.getDirectionStops(direction.id, signal),
    [direction.id],
  );
  return (
    <Card flush>
      <CardHeader
        title={t.route.stops}
        actions={
          state.status === "success" && state.data.stops.length > 0 ? (
            <span className="card__count">
              {state.data.stops.length} {t.route.stopCount}
            </span>
          ) : undefined
        }
      />
      <AsyncView
        state={state}
        onRetry={retry}
        skeleton={<ListSkeleton rows={5} />}
        isEmpty={(data) => data.stops.length === 0}
        empty={<EmptyState title={t.route.stopsEmptyTitle} body={t.route.stopsEmptyBody} />}
      >
        {(data) => (
          <ol className="list timeline">
            {data.stops.map(({ sequence, stop }) => (
              <li key={`${sequence}-${stop.id}`}>
                <span className="stop-marker" aria-hidden="true">
                  {sequence}
                </span>
                <div className="list__body">
                  <span className="sr-only">{`${sequence}. `}</span>
                  {stop.name}
                  {stop.name_en && <small>{stop.name_en}</small>}
                </div>
                {stop.is_demo && <DemoBadge />}
              </li>
            ))}
          </ol>
        )}
      </AsyncView>
    </Card>
  );
}

/**
 * Latest authorised positions for the route, polled in the background. Shows exactly what
 * the API returns: label, GPS timestamp and freshness. No ETA is computed yet, so the UI
 * says so instead of showing a number.
 */
function LiveVehiclesCard({
  routeId,
  directionId,
}: {
  routeId: string;
  directionId: string | null;
}) {
  const { state, retry } = useAsync((signal) => api.getLiveVehicles(routeId, signal), [routeId], {
    refreshIntervalMs: LIVE_REFRESH_MS,
  });
  return (
    <Card flush>
      <CardHeader title={t.route.live} />
      <AsyncView
        state={state}
        onRetry={retry}
        skeleton={<VehicleSkeleton rows={2} />}
        isEmpty={(data) =>
          data.vehicles.filter((v) => !directionId || v.direction_id === directionId).length === 0
        }
        empty={<EmptyState title={t.route.liveEmptyTitle} body={t.route.liveEmptyBody} />}
      >
        {(data) => (
          <ul className="list">
            {data.vehicles
              .filter((v) => !directionId || v.direction_id === directionId)
              .map((vehicle) => (
                <li key={vehicle.vehicle_id}>
                  <span className="vehicle-marker" data-freshness={vehicle.freshness}>
                    <BusIcon />
                  </span>
                  <div className="list__body">
                    <div className="row">
                      <strong>{vehicle.public_label ?? t.route.vehicleFallback}</strong>
                      {vehicle.is_demo && <DemoBadge />}
                    </div>
                    <p className="muted text-sm">
                      {t.route.lastGps} {formatTime(vehicle.recorded_at)} · {t.route.etaUnknown}
                    </p>
                  </div>
                  <FreshnessBadge freshness={vehicle.freshness} />
                </li>
              ))}
          </ul>
        )}
      </AsyncView>
      <div style={{ padding: "0 var(--space-5) var(--space-3)" }}>
        <RefreshStatus state={state} />
      </div>
    </Card>
  );
}
