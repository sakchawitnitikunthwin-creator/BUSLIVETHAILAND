import type { PublicRoute } from "@blt/shared";
import Link from "next/link";
import { t } from "@/lib/i18n";
import { Badge } from "@/components/ui/primitives";
import { DemoBadge } from "./badges";

export const routeEndpoints = (route: PublicRoute): string | null =>
  route.origin_name && route.destination_name
    ? `${route.origin_name} – ${route.destination_name}`
    : null;

export function RouteCard({ route }: { route: PublicRoute }) {
  return (
    <Link className="card card--link" href={`/route/?id=${route.id}`}>
      <div className="row" style={{ flexWrap: "nowrap", gap: "var(--space-3)" }}>
        <span className="route-code">{route.code}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3>{route.name}</h3>
          <p className="muted text-sm">{routeEndpoints(route) ?? route.operator.display_name}</p>
        </div>
      </div>
      <div className="row" style={{ marginTop: "var(--space-3)" }}>
        <Badge tone="primary">{t.mode[route.transport_mode]}</Badge>
        {route.is_demo && <DemoBadge />}
      </div>
    </Link>
  );
}
