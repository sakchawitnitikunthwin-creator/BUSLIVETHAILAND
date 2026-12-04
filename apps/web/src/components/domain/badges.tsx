import type { GpsFreshness, OperatorStatus } from "@blt/shared";
import { t } from "@/lib/i18n";
import { Badge, type BadgeTone } from "@/components/ui/primitives";

/** One mapping per status type, used on every surface, so a status always looks the same. */
const freshnessTone: Record<GpsFreshness, BadgeTone> = {
  ONLINE: "success",
  STALE: "warning",
  OFFLINE: "neutral",
};
export const FreshnessBadge = ({ freshness }: { freshness: GpsFreshness }) => (
  <Badge tone={freshnessTone[freshness]} dot>
    {t.freshness[freshness]}
  </Badge>
);

const operatorTone: Record<OperatorStatus, BadgeTone> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "error",
  SUSPENDED: "error",
};
export const OperatorStatusBadge = ({ status }: { status: OperatorStatus }) => (
  <Badge tone={operatorTone[status]} dot>
    {t.operatorStatus[status]}
  </Badge>
);

/** Shown wherever demo/simulated data appears, so it can never pass for real service data. */
export const DemoBadge = () => (
  <Badge tone="warning" title={t.demoExplain}>
    {t.demo}
  </Badge>
);
