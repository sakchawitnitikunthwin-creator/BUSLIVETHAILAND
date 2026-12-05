import {
  AdminOperatorListResponse,
  AdminRouteApplicationListResponse,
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
  method?: "GET" | "POST" | "PATCH" | "DELETE";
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
};
