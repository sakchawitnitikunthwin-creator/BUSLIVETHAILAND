import {
  AdminOperatorListResponse,
  AdminRouteApplicationListResponse,
  AdminRoutesResponse,
  CreatedResponse,
  DevicesResponse,
  OperatorDirectionOptionsResponse,
  OperatorRouteDetailResponse,
  OperatorStopResponse,
  OperatorStopsResponse,
  RoutePublicationDecisionResponse,
  TripsResponse,
  VehiclesResponse,
  type DeviceInput,
  type DirectionInput,
  type RoutePublicationDecisionRequest,
  type StopInput,
  type TripAction,
  type TripInput,
  type UpdateRouteRequest,
  type VehicleInput,
  ApiErrorBody,
  AuditLogResponse,
  DirectionStopsResponse,
  LiveVehiclesResponse,
  MeResponse,
  OkResponse,
  OperatorDecisionResponse,
  OperatorDetailResponse,
  OperatorMembersResponse,
  OperatorRoutesResponse,
  RegisterOperatorResponse,
  RouteApplicationDecisionResponse,
  RouteApplicationListResponse,
  RouteApplicationResponse,
  RouteDetailResponse,
  RouteListResponse,
  type InviteMemberRequest,
  type OperatorDecisionRequest,
  type RegisterOperatorRequest,
  type RouteApplicationDecisionRequest,
  type RouteApplicationInput,
  type UpdateMemberRequest,
  type UpdateOperatorRequest,
} from "@blt/shared";
import type { z } from "zod";
import { getWebEnv } from "./env";

export type ApiFailureKind =
  | "config"
  | "network"
  | "not_found"
  | "unauthenticated"
  | "forbidden"
  | "conflict"
  | "bad_request"
  | "server";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiFailureKind,
    message: string,
    /** Stable business-rule key from the API (e.g. "route_code_taken"). */
    readonly key?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  accessToken?: string;
  query?: Record<string, string | number | undefined>;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
}

const kindByStatus: Record<number, ApiFailureKind> = {
  400: "bad_request",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
};

async function request<S extends z.ZodType>(
  schema: S,
  path: string,
  options: RequestOptions = {},
): Promise<z.infer<S>> {
  const env = getWebEnv();
  if (!env.ok) throw new ApiError("config", `missing configuration: ${env.missing.join(", ")}`);

  const base = env.env.NEXT_PUBLIC_API_BASE_URL || window.location.origin;
  const url = new URL(`${base}/api/v1${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      signal: options.signal,
      headers: {
        ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("network", "network request failed");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ApiErrorBody.safeParse(body);
    const message = parsed.success ? parsed.data.error.message : `HTTP ${response.status}`;
    const key = parsed.success ? parsed.data.error.key : undefined;
    throw new ApiError(kindByStatus[response.status] ?? "server", message, key);
  }
  // Never render data the UI does not understand.
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError("server", "unexpected response shape");
  return parsed.data;
}

const id = encodeURIComponent;

export const api = {
  listRoutes: (query: { q?: string; limit?: number; offset?: number }, signal?: AbortSignal) =>
    request(RouteListResponse, "/routes", { query, signal }),
  getRoute: (routeId: string, signal?: AbortSignal) =>
    request(RouteDetailResponse, `/routes/${encodeURIComponent(routeId)}`, { signal }),
  getDirectionStops: (directionId: string, signal?: AbortSignal) =>
    request(DirectionStopsResponse, `/directions/${encodeURIComponent(directionId)}/stops`, {
      signal,
    }),
  getLiveVehicles: (routeId: string, signal?: AbortSignal) =>
    request(LiveVehiclesResponse, `/routes/${encodeURIComponent(routeId)}/vehicles/live`, {
      signal,
    }),
  getMe: (accessToken: string, signal?: AbortSignal) =>
    request(MeResponse, "/me", { accessToken, signal }),
  updateProfile: (accessToken: string, displayName: string) =>
    request(OkResponse, "/me", {
      accessToken,
      method: "PATCH",
      body: { display_name: displayName },
    }),
  respondToInvitation: (accessToken: string, operatorId: string, accept: boolean) =>
    request(OkResponse, `/me/invitations/${id(operatorId)}/respond`, {
      accessToken,
      method: "POST",
      body: { accept },
    }),

  // ---------------------------------------------------------------- operator portal
  registerOperator: (accessToken: string, body: RegisterOperatorRequest) =>
    request(RegisterOperatorResponse, "/operator/applications", {
      accessToken,
      method: "POST",
      body,
    }),
  getOperator: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(OperatorDetailResponse, `/operators/${id(operatorId)}`, { accessToken, signal }),
  updateOperator: (accessToken: string, operatorId: string, body: UpdateOperatorRequest) =>
    request(OkResponse, `/operators/${id(operatorId)}`, { accessToken, method: "PATCH", body }),
  resubmitOperator: (accessToken: string, operatorId: string) =>
    request(OkResponse, `/operators/${id(operatorId)}/resubmit`, { accessToken, method: "POST" }),
  listMembers: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(OperatorMembersResponse, `/operators/${id(operatorId)}/members`, {
      accessToken,
      signal,
    }),
  inviteMember: (accessToken: string, operatorId: string, body: InviteMemberRequest) =>
    request(OkResponse, `/operators/${id(operatorId)}/members`, {
      accessToken,
      method: "POST",
      body,
    }),
  updateMember: (
    accessToken: string,
    operatorId: string,
    memberId: string,
    body: UpdateMemberRequest,
  ) =>
    request(OkResponse, `/operators/${id(operatorId)}/members/${id(memberId)}`, {
      accessToken,
      method: "PATCH",
      body,
    }),
  removeMember: (accessToken: string, operatorId: string, memberId: string) =>
    request(OkResponse, `/operators/${id(operatorId)}/members/${id(memberId)}`, {
      accessToken,
      method: "DELETE",
    }),
  listOperatorRoutes: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(OperatorRoutesResponse, `/operators/${id(operatorId)}/routes`, { accessToken, signal }),
  listRouteApplications: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(RouteApplicationListResponse, `/operators/${id(operatorId)}/route-applications`, {
      accessToken,
      signal,
    }),
  saveRouteApplication: (
    accessToken: string,
    operatorId: string,
    applicationId: string | null,
    body: RouteApplicationInput,
  ) =>
    request(
      RouteApplicationResponse,
      `/operators/${id(operatorId)}/route-applications${applicationId ? `/${id(applicationId)}` : ""}`,
      { accessToken, method: applicationId ? "PATCH" : "POST", body },
    ),
  submitRouteApplication: (accessToken: string, operatorId: string, applicationId: string) =>
    request(
      RouteApplicationResponse,
      `/operators/${id(operatorId)}/route-applications/${id(applicationId)}/submit`,
      { accessToken, method: "POST" },
    ),
  deleteRouteApplication: (accessToken: string, operatorId: string, applicationId: string) =>
    request(OkResponse, `/operators/${id(operatorId)}/route-applications/${id(applicationId)}`, {
      accessToken,
      method: "DELETE",
    }),

  // ---------------------------------------------------------------- route editor
  getOperatorRoute: (
    accessToken: string,
    operatorId: string,
    routeId: string,
    signal?: AbortSignal,
  ) =>
    request(OperatorRouteDetailResponse, `/operators/${id(operatorId)}/routes/${id(routeId)}`, {
      accessToken,
      signal,
    }),
  updateRoute: (
    accessToken: string,
    operatorId: string,
    routeId: string,
    body: UpdateRouteRequest,
  ) =>
    request(OkResponse, `/operators/${id(operatorId)}/routes/${id(routeId)}`, {
      accessToken,
      method: "PATCH",
      body,
    }),
  routePublication: (
    accessToken: string,
    operatorId: string,
    routeId: string,
    action: "request-publication" | "unpublish",
  ) =>
    request(OkResponse, `/operators/${id(operatorId)}/routes/${id(routeId)}/${action}`, {
      accessToken,
      method: "POST",
    }),
  listDirections: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(OperatorDirectionOptionsResponse, `/operators/${id(operatorId)}/directions`, {
      accessToken,
      signal,
    }),
  saveDirection: (
    accessToken: string,
    operatorId: string,
    target: { routeId: string } | { directionId: string },
    body: DirectionInput,
  ) =>
    "routeId" in target
      ? request(
          CreatedResponse,
          `/operators/${id(operatorId)}/routes/${id(target.routeId)}/directions`,
          {
            accessToken,
            method: "POST",
            body,
          },
        )
      : request(OkResponse, `/operators/${id(operatorId)}/directions/${id(target.directionId)}`, {
          accessToken,
          method: "PATCH",
          body,
        }),
  deleteDirection: (accessToken: string, operatorId: string, directionId: string) =>
    request(OkResponse, `/operators/${id(operatorId)}/directions/${id(directionId)}`, {
      accessToken,
      method: "DELETE",
    }),
  setDirectionStops: (
    accessToken: string,
    operatorId: string,
    directionId: string,
    stopIds: string[],
  ) =>
    request(OkResponse, `/operators/${id(operatorId)}/directions/${id(directionId)}/stops`, {
      accessToken,
      method: "PUT",
      body: { stop_ids: stopIds },
    }),
  listStops: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(OperatorStopsResponse, `/operators/${id(operatorId)}/stops`, { accessToken, signal }),
  saveStop: (accessToken: string, operatorId: string, stopId: string | null, body: StopInput) =>
    request(
      OperatorStopResponse,
      `/operators/${id(operatorId)}/stops${stopId ? `/${id(stopId)}` : ""}`,
      {
        accessToken,
        method: stopId ? "PATCH" : "POST",
        body,
      },
    ),
  deleteStop: (accessToken: string, operatorId: string, stopId: string) =>
    request(OkResponse, `/operators/${id(operatorId)}/stops/${id(stopId)}`, {
      accessToken,
      method: "DELETE",
    }),

  // ---------------------------------------------------------------- fleet & trips
  listVehicles: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(VehiclesResponse, `/operators/${id(operatorId)}/vehicles`, { accessToken, signal }),
  listDevices: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(DevicesResponse, `/operators/${id(operatorId)}/devices`, { accessToken, signal }),
  saveFleetItem: (
    accessToken: string,
    operatorId: string,
    kind: "vehicles" | "devices",
    itemId: string | null,
    body: VehicleInput | DeviceInput,
  ) =>
    request(
      itemId ? OkResponse : CreatedResponse,
      `/operators/${id(operatorId)}/${kind}${itemId ? `/${id(itemId)}` : ""}`,
      { accessToken, method: itemId ? "PATCH" : "POST", body },
    ),
  deleteFleetItem: (
    accessToken: string,
    operatorId: string,
    kind: "vehicles" | "devices",
    itemId: string,
  ) =>
    request(OkResponse, `/operators/${id(operatorId)}/${kind}/${id(itemId)}`, {
      accessToken,
      method: "DELETE",
    }),
  listTrips: (accessToken: string, operatorId: string, signal?: AbortSignal) =>
    request(TripsResponse, `/operators/${id(operatorId)}/trips`, { accessToken, signal }),
  createTrip: (accessToken: string, operatorId: string, body: TripInput) =>
    request(CreatedResponse, `/operators/${id(operatorId)}/trips`, {
      accessToken,
      method: "POST",
      body,
    }),
  tripAction: (accessToken: string, operatorId: string, tripId: string, action: TripAction) =>
    request(OkResponse, `/operators/${id(operatorId)}/trips/${id(tripId)}/${action}`, {
      accessToken,
      method: "POST",
    }),
  deleteTrip: (accessToken: string, operatorId: string, tripId: string) =>
    request(OkResponse, `/operators/${id(operatorId)}/trips/${id(tripId)}`, {
      accessToken,
      method: "DELETE",
    }),

  // ---------------------------------------------------------------- platform admin
  adminListOperators: (accessToken: string, status: string | undefined, signal?: AbortSignal) =>
    request(AdminOperatorListResponse, "/admin/operators", {
      accessToken,
      signal,
      query: { status },
    }),
  adminDecideOperator: (accessToken: string, operatorId: string, body: OperatorDecisionRequest) =>
    request(OperatorDecisionResponse, `/admin/operators/${id(operatorId)}/decision`, {
      accessToken,
      method: "POST",
      body,
    }),
  adminListRouteApplications: (
    accessToken: string,
    status: string | undefined,
    signal?: AbortSignal,
  ) =>
    request(AdminRouteApplicationListResponse, "/admin/route-applications", {
      accessToken,
      signal,
      query: { status },
    }),
  adminDecideRouteApplication: (
    accessToken: string,
    applicationId: string,
    body: RouteApplicationDecisionRequest,
  ) =>
    request(
      RouteApplicationDecisionResponse,
      `/admin/route-applications/${id(applicationId)}/decision`,
      { accessToken, method: "POST", body },
    ),
  adminListAuditLogs: (accessToken: string, signal?: AbortSignal) =>
    request(AuditLogResponse, "/admin/audit-logs", { accessToken, signal }),
  adminListRoutes: (accessToken: string, view: string, signal?: AbortSignal) =>
    request(AdminRoutesResponse, "/admin/routes", { accessToken, signal, query: { view } }),
  adminDecideRoute: (accessToken: string, routeId: string, body: RoutePublicationDecisionRequest) =>
    request(RoutePublicationDecisionResponse, `/admin/routes/${id(routeId)}/decision`, {
      accessToken,
      method: "POST",
      body,
    }),
};
