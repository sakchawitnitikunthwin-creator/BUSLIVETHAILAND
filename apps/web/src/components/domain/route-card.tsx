import type { PublicRoute } from "@blt/shared";
import Link from "next/link";
import { t } from "@/lib/i18n";
import { ArrowRightIcon } from "@/components/ui/icons";
import { Badge } from "@/components/ui/primitives";
import { DemoBadge } from "./badges";

export const routeEndpoints = (route: PublicRoute): string | null =>
  route.origin_name && route.destination_name
    ? `${route.origin_name} – ${route.destination_name}`
    : null;

/** Origin and destination drawn as two stops on a line. Renders nothing if either is unknown. */
export function OriginDestination({ route }: { route: PublicRoute }) {
  if (!route.origin_name || !route.destination_name) return null;
  return (
    <ul className="od">
      <li>
        <span className="od__label">{t.home.from}</span>
        <span className="od__name">{route.origin_name}</span>
      </li>
      <li>
        <span className="od__label">{t.home.to}</span>
        <span className="od__name">{route.destination_name}</span>
      </li>
    </ul>
  );
}

export function RouteCard({ route }: { route: PublicRoute }) {
  return (
    <Link className="card card--link route-card" href={`/route/?id=${route.id}`}>
      <div className="route-card__head">
        <span className="route-code">{route.code}</span>
        <div className="route-card__title">
          <h3>{route.name}</h3>
          <p className="muted text-sm">{route.operator.display_name}</p>
        </div>
        <span className="route-card__go" aria-hidden="true">
          <ArrowRightIcon />
        </span>
      </div>
      <OriginDestination route={route} />
      <div className="route-card__foot">
        <Badge tone="primary">{t.mode[route.transport_mode]}</Badge>
        {route.is_demo && <DemoBadge />}
      </div>
    </Link>
  );
}
