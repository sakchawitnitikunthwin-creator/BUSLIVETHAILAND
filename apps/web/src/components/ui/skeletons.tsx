import type { CSSProperties, ReactNode } from "react";
import { t } from "@/lib/i18n";

/**
 * Skeleton library. Every skeleton mirrors the dimensions of the component it stands in
 * for (same class names / paddings / row heights), so swapping to real content does not
 * move the layout. Animation is a flat-colour opacity pulse — never a gradient shimmer —
 * and is disabled under prefers-reduced-motion.
 */
export function Skeleton({
  width,
  height,
  variant = "block",
  style,
}: {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  variant?: "block" | "text" | "circle";
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={`skeleton${variant === "block" ? "" : ` skeleton--${variant}`}`}
      style={{ width, height, ...style }}
    />
  );
}

/** Announces loading once to assistive tech; the grey boxes themselves are hidden from it. */
export function SkeletonRegion({
  children,
  label = t.loading,
}: {
  children: ReactNode;
  label?: string;
}) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const widths = ["72%", "58%", "81%", "64%", "49%", "76%"];
const pick = (i: number) => widths[i % widths.length];

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card">
      <Skeleton variant="text" width="45%" style={{ fontSize: "var(--text-lg)" }} />
      {range(lines).map((i) => (
        <Skeleton key={i} variant="text" width={pick(i)} />
      ))}
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="card stat">
      <div style={{ flex: 1 }}>
        <Skeleton variant="text" width="7rem" style={{ fontSize: "var(--text-sm)" }} />
        <Skeleton width="3rem" height="2.25rem" />
      </div>
      <Skeleton
        width="2.75rem"
        height="2.75rem"
        style={{ flex: "none", borderRadius: "var(--radius-md)" }}
      />
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 3 }: { rows?: number; columns?: number }) {
  return (
    <div className="table-wrap">
      <table className="table" aria-hidden="true">
        <thead>
          <tr>
            {range(columns).map((c) => (
              <th key={c}>
                <Skeleton variant="text" width="5rem" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {range(rows).map((r) => (
            <tr key={r}>
              {range(columns).map((c) => (
                <td key={c}>
                  <Skeleton variant="text" width={c === 0 ? "10rem" : "5rem"} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ListSkeleton({
  rows = 5,
  marker = "circle",
}: {
  rows?: number;
  marker?: "circle" | "square";
}) {
  return (
    <ul className={`list${marker === "circle" ? " timeline" : ""}`} aria-hidden="true">
      {range(rows).map((i) => (
        <li key={i}>
          {marker === "circle" ? (
            <Skeleton variant="circle" width="1.75rem" height="1.75rem" style={{ flex: "none" }} />
          ) : (
            <Skeleton width="2.25rem" height="2.25rem" style={{ flex: "none" }} />
          )}
          <div className="list__body">
            <Skeleton variant="text" width={pick(i)} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="card">
      <div className="row" style={{ gap: "var(--space-4)", flexWrap: "nowrap" }}>
        <Skeleton variant="circle" width="3rem" height="3rem" style={{ flex: "none" }} />
        <div style={{ flex: 1 }}>
          <Skeleton variant="text" width="40%" style={{ fontSize: "var(--text-lg)" }} />
          <Skeleton variant="text" width="60%" style={{ fontSize: "var(--text-sm)" }} />
        </div>
      </div>
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div className="card">
      <Skeleton variant="text" width="35%" style={{ fontSize: "var(--text-lg)" }} />
      <div className="chart-skeleton" style={{ marginTop: "var(--space-4)" }}>
        {[45, 70, 55, 85, 60, 75, 40, 65].map((h, i) => (
          <Skeleton key={i} height={`${h}%`} />
        ))}
      </div>
    </div>
  );
}

/** Stands in for RouteCard — same head row, origin/destination block and footer. */
export function RouteSkeleton() {
  return (
    <div className="card route-card">
      <div className="route-card__head">
        <Skeleton
          width="3rem"
          height="2.25rem"
          style={{ flex: "none", borderRadius: "var(--radius-md)" }}
        />
        <div className="route-card__title">
          <Skeleton variant="text" width="70%" />
          <Skeleton variant="text" width="50%" style={{ fontSize: "var(--text-sm)" }} />
        </div>
        <Skeleton variant="circle" width="2.25rem" height="2.25rem" style={{ flex: "none" }} />
      </div>
      <div className="od">
        <Skeleton variant="text" width="65%" style={{ fontSize: "var(--text-sm)" }} />
        <Skeleton variant="text" width="55%" style={{ fontSize: "var(--text-sm)" }} />
      </div>
      <div className="route-card__foot">
        <Skeleton width="4.5rem" height="1.5rem" style={{ borderRadius: "var(--radius-full)" }} />
        <Skeleton width="5rem" height="1.5rem" style={{ borderRadius: "var(--radius-full)" }} />
      </div>
    </div>
  );
}

export function RouteListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid--3">
      {range(count).map((i) => (
        <RouteSkeleton key={i} />
      ))}
    </div>
  );
}

/** Stands in for a live-vehicle row: marker, label + GPS time, freshness badge, ETA line. */
export function VehicleSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <ul className="list" aria-hidden="true">
      {range(rows).map((i) => (
        <li key={i}>
          <Skeleton
            width="2.25rem"
            height="2.25rem"
            style={{ flex: "none", borderRadius: "var(--radius-md)" }}
          />
          <div className="list__body">
            <Skeleton variant="text" width="50%" />
            <Skeleton variant="text" width="75%" style={{ fontSize: "var(--text-sm)" }} />
          </div>
          <Skeleton width="4.5rem" height="1.5rem" style={{ borderRadius: "var(--radius-full)" }} />
        </li>
      ))}
    </ul>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="stack-lg">
      <div className="grid grid--3">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
      <div className="card card--flush">
        <div className="card__header">
          <Skeleton variant="text" width="8rem" style={{ fontSize: "var(--text-lg)" }} />
          <Skeleton
            width="12rem"
            height="var(--control-height)"
            style={{ borderRadius: "var(--radius-md)" }}
          />
        </div>
        <TableSkeleton rows={4} columns={3} />
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <Skeleton variant="text" width="14rem" style={{ fontSize: "var(--text-2xl)" }} />
        <Skeleton variant="text" width="22rem" style={{ maxWidth: "100%" }} />
      </div>
      <CardSkeleton lines={4} />
    </div>
  );
}
