import type {
  DeviceStatus,
  GpsFreshness,
  MemberStatus,
  OperatorStatus,
  RouteApplicationStatus,
  RouteStatus,
  TripStatus,
  VehicleStatus,
} from "@blt/shared";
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

const applicationTone: Record<RouteApplicationStatus, BadgeTone> = {
  DRAFT: "neutral",
  SUBMITTED: "primary",
  NEEDS_CHANGES: "warning",
  APPROVED: "success",
  REJECTED: "error",
};
export const ApplicationStatusBadge = ({ status }: { status: RouteApplicationStatus }) => (
  <Badge tone={applicationTone[status]} dot>
    {t.applicationStatus[status]}
  </Badge>
);

const memberTone: Record<MemberStatus, BadgeTone> = {
  INVITED: "warning",
  ACTIVE: "success",
  SUSPENDED: "error",
  REMOVED: "neutral",
};
export const MemberStatusBadge = ({ status }: { status: MemberStatus }) => (
  <Badge tone={memberTone[status]} dot>
    {t.memberStatus[status]}
  </Badge>
);

const routeTone: Record<RouteStatus, BadgeTone> = {
  DRAFT: "neutral",
  PUBLISHED: "success",
  SUSPENDED: "error",
  ARCHIVED: "neutral",
};
export const RouteStatusBadge = ({ status }: { status: RouteStatus }) => (
  <Badge tone={routeTone[status]} dot>
    {t.routeStatus[status]}
  </Badge>
);

const vehicleTone: Record<VehicleStatus, BadgeTone> = {
  ACTIVE: "success",
  INACTIVE: "neutral",
  MAINTENANCE: "warning",
  RETIRED: "neutral",
};
export const VehicleStatusBadge = ({ status }: { status: VehicleStatus }) => (
  <Badge tone={vehicleTone[status]} dot>
    {t.vehicleStatus[status]}
  </Badge>
);

export const DeviceStatusBadge = ({ status }: { status: DeviceStatus }) => (
  <Badge tone={status === "ACTIVE" ? "success" : "neutral"} dot>
    {t.deviceStatus[status]}
  </Badge>
);

const tripTone: Record<TripStatus, BadgeTone> = {
  SCHEDULED: "primary",
  ACTIVE: "success",
  COMPLETED: "neutral",
  CANCELLED: "error",
};
export const TripStatusBadge = ({ status }: { status: TripStatus }) => (
  <Badge tone={tripTone[status]} dot>
    {t.tripStatus[status]}
  </Badge>
);
