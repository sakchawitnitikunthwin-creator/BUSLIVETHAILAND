import { z } from "zod";
import {
  DirectionType,
  GpsFreshness,
  MemberRole,
  MemberStatus,
  OperatorStatus,
  ProvinceCode,
  TransportMode,
  Uuid,
} from "./domain";

// ------------------------------------------------------------------ errors
export const ApiErrorCode = z.enum([
  "BAD_REQUEST",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "RATE_LIMITED",
  "UPSTREAM_ERROR",
  "INTERNAL",
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiErrorBody = z.object({
  error: z.object({ code: ApiErrorCode, message: z.string() }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;

// ------------------------------------------------------------------ public catalogue
export const PublicOperator = z.object({
  id: Uuid,
  slug: z.string(),
  display_name: z.string(),
  is_demo: z.boolean(),
});
export type PublicOperator = z.infer<typeof PublicOperator>;

export const PublicRoute = z.object({
  id: Uuid,
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  origin_name: z.string().nullable(),
  destination_name: z.string().nullable(),
  transport_mode: TransportMode,
  province_codes: z.array(z.string()),
  is_demo: z.boolean(),
  operator: PublicOperator,
});
export type PublicRoute = z.infer<typeof PublicRoute>;

/** Search text: trimmed, bounded, and stripped of characters that are PostgREST filter syntax. */
export const SearchText = z
  .string()
  .trim()
  .max(80)
  .transform((value) =>
    value
      .replace(/[,()%*\\"':]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );

export const RouteListQuery = z.object({
  q: SearchText.optional(),
  province: ProvinceCode.optional(),
  operator_id: Uuid.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type RouteListQuery = z.infer<typeof RouteListQuery>;

export const RouteListResponse = z.object({
  routes: z.array(PublicRoute),
  limit: z.number(),
  offset: z.number(),
  has_more: z.boolean(),
});
export type RouteListResponse = z.infer<typeof RouteListResponse>;

export const PublicDirection = z.object({
  id: Uuid,
  route_id: Uuid,
  direction_type: DirectionType,
  name: z.string(),
  origin_name: z.string().nullable(),
  destination_name: z.string().nullable(),
  /** GeoJSON LineString, only when the operator supplied one. */
  geometry: z.unknown().nullable(),
  geometry_verified: z.boolean(),
  sort_order: z.number(),
});
export type PublicDirection = z.infer<typeof PublicDirection>;

export const RouteDetailResponse = z.object({
  route: PublicRoute,
  directions: z.array(PublicDirection),
});
export type RouteDetailResponse = z.infer<typeof RouteDetailResponse>;

export const DirectionListResponse = z.object({ directions: z.array(PublicDirection) });
export type DirectionListResponse = z.infer<typeof DirectionListResponse>;

export const PublicStop = z.object({
  id: Uuid,
  name: z.string(),
  name_en: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  province_code: z.string().nullable(),
  is_demo: z.boolean(),
});
export type PublicStop = z.infer<typeof PublicStop>;

export const DirectionStop = z.object({
  sequence: z.number(),
  distance_from_start_m: z.number().nullable(),
  stop: PublicStop,
});
export type DirectionStop = z.infer<typeof DirectionStop>;

export const DirectionStopsResponse = z.object({ stops: z.array(DirectionStop) });
export type DirectionStopsResponse = z.infer<typeof DirectionStopsResponse>;

export const LiveVehicle = z.object({
  vehicle_id: Uuid,
  public_label: z.string().nullable(),
  route_id: Uuid,
  direction_id: Uuid,
  trip_id: Uuid,
  latitude: z.number(),
  longitude: z.number(),
  heading_deg: z.number().nullable(),
  speed_mps: z.number().nullable(),
  recorded_at: z.string(),
  /** True when the position is simulated/demo data rather than a real authorised device. */
  is_demo: z.boolean(),
  freshness: GpsFreshness,
});
export type LiveVehicle = z.infer<typeof LiveVehicle>;

export const LiveVehiclesResponse = z.object({
  vehicles: z.array(LiveVehicle),
  server_time: z.string(),
});
export type LiveVehiclesResponse = z.infer<typeof LiveVehiclesResponse>;

// ------------------------------------------------------------------ authenticated
export const Membership = z.object({
  operator_id: Uuid,
  role: MemberRole,
  status: MemberStatus,
  operator: z.object({
    id: Uuid,
    slug: z.string(),
    display_name: z.string(),
    status: OperatorStatus,
    is_demo: z.boolean(),
  }),
});
export type Membership = z.infer<typeof Membership>;

export const MeResponse = z.object({
  user: z.object({ id: Uuid, display_name: z.string().nullable() }),
  is_platform_admin: z.boolean(),
  memberships: z.array(Membership),
});
export type MeResponse = z.infer<typeof MeResponse>;

export const HealthResponse = z.object({
  status: z.literal("ok"),
  service: z.string(),
  environment: z.string(),
  time: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
