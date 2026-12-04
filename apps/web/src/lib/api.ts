import {
  ApiErrorBody,
  DirectionStopsResponse,
  LiveVehiclesResponse,
  MeResponse,
  RouteDetailResponse,
  RouteListResponse,
} from "@blt/shared";
import type { z } from "zod";
import { getWebEnv } from "./env";

export type ApiFailureKind = "config" | "network" | "not_found" | "unauthenticated" | "server";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiFailureKind,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  accessToken?: string;
  query?: Record<string, string | number | undefined>;
}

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
      signal: options.signal,
      headers: options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {},
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("network", "network request failed");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ApiErrorBody.safeParse(body);
    const message = parsed.success ? parsed.data.error.message : `HTTP ${response.status}`;
    if (response.status === 404) throw new ApiError("not_found", message);
    if (response.status === 401) throw new ApiError("unauthenticated", message);
    throw new ApiError("server", message);
  }
  // Never render data the UI does not understand.
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError("server", "unexpected response shape");
  return parsed.data;
}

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
};
