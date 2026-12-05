import { z } from "zod";
import {
  DirectionType,
  GpsFreshness,
  MemberRole,
  MemberStatus,
  OperatorStatus,
  ProvinceCode,
  RouteApplicationStatus,
  RouteStatus,
  TransportMode,
  Uuid,
} from "./domain";

// ------------------------------------------------------------------ errors
export const ApiErrorCode = z.enum([
  "BAD_REQUEST",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "UPSTREAM_ERROR",
  "INTERNAL",
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiErrorBody = z.object({
  error: z.object({
    code: ApiErrorCode,
    message: z.string(),
    /** Stable machine key for business-rule failures (e.g. "route_code_taken"). */
    key: z.string().optional(),
  }),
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

// ------------------------------------------------------------------ onboarding (Phase 2)
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const Email = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .regex(/^\S+@\S+\.\S+$/);

export const UpdateProfileRequest = z.object({ display_name: text(120) });
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequest>;

export const RegisterOperatorRequest = z.object({
  display_name: text(200),
  legal_name: text(300),
  business_registration_number: optionalText(60),
  contact_name: text(200),
  contact_email: Email,
  contact_phone: text(40),
  address: optionalText(1000),
  description: optionalText(2000),
});
export type RegisterOperatorRequest = z.input<typeof RegisterOperatorRequest>;

export const RegisterOperatorResponse = z.object({ operator_id: Uuid });
export type RegisterOperatorResponse = z.infer<typeof RegisterOperatorResponse>;

export const OperatorProfile = z.object({
  id: Uuid,
  slug: z.string(),
  display_name: z.string(),
  description: z.string().nullable(),
  website_url: z.string().nullable(),
  public_contact_phone: z.string().nullable(),
  status: OperatorStatus,
  public_tracking_enabled: z.boolean(),
  is_demo: z.boolean(),
  created_at: z.string(),
  status_changed_at: z.string().nullable(),
});
export type OperatorProfile = z.infer<typeof OperatorProfile>;

/** Verification details: visible to the operator's OWNER/ADMIN and platform admins only. */
export const OperatorPrivateDetails = z.object({
  legal_name: z.string().nullable(),
  business_registration_number: z.string().nullable(),
  contact_name: z.string().nullable(),
  contact_email: z.string().nullable(),
  contact_phone: z.string().nullable(),
  address: z.string().nullable(),
  review_note: z.string().nullable(),
});
export type OperatorPrivateDetails = z.infer<typeof OperatorPrivateDetails>;

export const OperatorDetailResponse = z.object({
  operator: OperatorProfile,
  private: OperatorPrivateDetails.nullable(),
  my_role: MemberRole.nullable(),
});
export type OperatorDetailResponse = z.infer<typeof OperatorDetailResponse>;

export const UpdateOperatorRequest = z
  .object({
    display_name: text(200),
    description: optionalText(2000),
    website_url: z
      .string()
      .trim()
      .max(500)
      .regex(/^https?:\/\/\S+$/)
      .nullable(),
    public_contact_phone: optionalText(40),
    legal_name: text(300),
    business_registration_number: optionalText(60),
    contact_name: text(200),
    contact_email: Email,
    contact_phone: text(40),
    address: optionalText(1000),
  })
  .partial();
export type UpdateOperatorRequest = z.input<typeof UpdateOperatorRequest>;

export const OperatorMember = z.object({
  id: Uuid,
  user_id: Uuid,
  role: MemberRole,
  status: MemberStatus,
  display_name: z.string().nullable(),
  masked_email: z.string().nullable(),
  created_at: z.string(),
});
export type OperatorMember = z.infer<typeof OperatorMember>;

export const OperatorMembersResponse = z.object({ members: z.array(OperatorMember) });
export type OperatorMembersResponse = z.infer<typeof OperatorMembersResponse>;

/** Ownership is never granted through an invitation. */
export const InvitableRole = z.enum(["ADMIN", "DISPATCHER", "VIEWER"]);
export type InvitableRole = z.infer<typeof InvitableRole>;

export const InviteMemberRequest = z.object({ email: Email, role: InvitableRole });
export type InviteMemberRequest = z.infer<typeof InviteMemberRequest>;

export const UpdateMemberRequest = z
  .object({ role: InvitableRole, status: z.enum(["ACTIVE", "SUSPENDED"]) })
  .partial()
  .refine((value) => value.role !== undefined || value.status !== undefined, "nothing to change");
export type UpdateMemberRequest = z.infer<typeof UpdateMemberRequest>;

export const InvitationResponseRequest = z.object({ accept: z.boolean() });
export type InvitationResponseRequest = z.infer<typeof InvitationResponseRequest>;

export const OkResponse = z.object({ ok: z.literal(true) });
export type OkResponse = z.infer<typeof OkResponse>;

/**
 * What an operator proposes. Stops are names only at this stage: coordinates are captured
 * and verified later (Phase 3) and are never guessed.
 */
export const RouteProposal = z.object({
  origin_name: optionalText(200),
  destination_name: optionalText(200),
  description: optionalText(2000),
  directions: z
    .array(
      z.object({
        direction_type: DirectionType,
        name: text(200),
        stops: z
          .array(z.object({ name: text(200) }))
          .max(150)
          .default([]),
      }),
    )
    .max(4)
    .default([]),
});
export type RouteProposal = z.infer<typeof RouteProposal>;

export const RouteApplicationInput = z.object({
  route_code: text(30),
  route_name: text(200),
  transport_mode: TransportMode,
  province_codes: z.array(ProvinceCode).max(77).default([]),
  proposal: RouteProposal,
  evidence_notes: optionalText(5000),
});
export type RouteApplicationInput = z.input<typeof RouteApplicationInput>;

export const RouteApplication = z.object({
  id: Uuid,
  operator_id: Uuid,
  status: RouteApplicationStatus,
  route_code: z.string(),
  route_name: z.string(),
  transport_mode: TransportMode,
  province_codes: z.array(z.string()),
  // Stored JSON may predate the current schema, so read it leniently.
  proposal: z.record(z.string(), z.unknown()),
  evidence_notes: z.string().nullable(),
  review_note: z.string().nullable(),
  submitted_at: z.string().nullable(),
  reviewed_at: z.string().nullable(),
  resulting_route_id: Uuid.nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type RouteApplication = z.infer<typeof RouteApplication>;

export const RouteApplicationListResponse = z.object({ applications: z.array(RouteApplication) });
export type RouteApplicationListResponse = z.infer<typeof RouteApplicationListResponse>;

export const RouteApplicationResponse = z.object({ application: RouteApplication });
export type RouteApplicationResponse = z.infer<typeof RouteApplicationResponse>;

/** Routes as their operator sees them (any status). */
export const OperatorRoute = z.object({
  id: Uuid,
  code: z.string(),
  name: z.string(),
  origin_name: z.string().nullable(),
  destination_name: z.string().nullable(),
  transport_mode: TransportMode,
  status: RouteStatus,
  is_demo: z.boolean(),
});
export type OperatorRoute = z.infer<typeof OperatorRoute>;

export const OperatorRoutesResponse = z.object({ routes: z.array(OperatorRoute) });
export type OperatorRoutesResponse = z.infer<typeof OperatorRoutesResponse>;

// ------------------------------------------------------------------ platform admin
export const AdminOperator = OperatorProfile.extend({ private: OperatorPrivateDetails.nullable() });
export type AdminOperator = z.infer<typeof AdminOperator>;

export const AdminOperatorListResponse = z.object({ operators: z.array(AdminOperator) });
export type AdminOperatorListResponse = z.infer<typeof AdminOperatorListResponse>;

export const AdminOperatorQuery = z.object({ status: OperatorStatus.optional() });

export const OperatorDecisionRequest = z.object({
  decision: z.enum(["APPROVE", "REJECT", "SUSPEND"]),
  note: optionalText(2000),
});
export type OperatorDecisionRequest = z.input<typeof OperatorDecisionRequest>;

export const OperatorDecisionResponse = z.object({ status: OperatorStatus });
export type OperatorDecisionResponse = z.infer<typeof OperatorDecisionResponse>;

export const AdminRouteApplication = RouteApplication.extend({
  operator: z.object({ id: Uuid, display_name: z.string(), status: OperatorStatus }),
});
export type AdminRouteApplication = z.infer<typeof AdminRouteApplication>;

export const AdminRouteApplicationListResponse = z.object({
  applications: z.array(AdminRouteApplication),
});
export type AdminRouteApplicationListResponse = z.infer<typeof AdminRouteApplicationListResponse>;

export const AdminRouteApplicationQuery = z.object({ status: RouteApplicationStatus.optional() });

export const RouteApplicationDecisionRequest = z.object({
  decision: z.enum(["APPROVE", "REJECT", "REQUEST_CHANGES"]),
  note: optionalText(2000),
});
export type RouteApplicationDecisionRequest = z.input<typeof RouteApplicationDecisionRequest>;

export const RouteApplicationDecisionResponse = z.object({ route_id: Uuid.nullable() });
export type RouteApplicationDecisionResponse = z.infer<typeof RouteApplicationDecisionResponse>;

export const AuditLogEntry = z.object({
  id: z.number(),
  actor_user_id: Uuid.nullable(),
  operator_id: Uuid.nullable(),
  action: z.string(),
  entity_type: z.string(),
  entity_id: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  created_at: z.string(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntry>;

export const AuditLogResponse = z.object({ entries: z.array(AuditLogEntry) });
export type AuditLogResponse = z.infer<typeof AuditLogResponse>;
