import { EnvValidationError, type ApiErrorBody, type HealthResponse } from "@blt/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { AppDeps, AppEnv } from "./lib/context";
import { HttpError } from "./lib/errors";
import { withContext } from "./lib/middleware";
import { adminRoutes } from "./routes/admin";
import { fleetRoutes } from "./routes/fleet";
import { meRoutes } from "./routes/me";
import { operatorRoutes } from "./routes/operator";
import { publicRoutes } from "./routes/public";

export function createApp(deps: AppDeps = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", secureHeaders());
  app.use("*", withContext(deps));
  app.use(
    "/api/*",
    cors({
      origin: (origin, c) => (c.get("env").ALLOWED_ORIGINS.includes(origin) ? origin : null),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
      maxAge: 600,
    }),
  );

  const v1 = new Hono<AppEnv>();
  v1.get("/health", (c) => {
    const body: HealthResponse = {
      status: "ok",
      service: "bus-live-thailand-api",
      environment: c.get("env").ENVIRONMENT,
      time: (deps.now?.() ?? new Date()).toISOString(),
    };
    return c.json(body);
  });
  v1.route("/", publicRoutes);
  v1.route("/", meRoutes);
  v1.route("/", operatorRoutes);
  v1.route("/", fleetRoutes);
  v1.route("/", adminRoutes);
  app.route("/api/v1", v1);

  app.notFound((c) =>
    c.json<ApiErrorBody>({ error: { code: "NOT_FOUND", message: "no such endpoint" } }, 404),
  );

  app.onError((error, c) => {
    if (error instanceof HttpError) return c.json(error.toBody(), error.status);
    if (error instanceof EnvValidationError) {
      // Names of the misconfigured variables only; values are never logged.
      console.error(error.message);
      return c.json<ApiErrorBody>(
        { error: { code: "INTERNAL", message: "service is misconfigured" } },
        500,
      );
    }
    console.error("unhandled error", error);
    return c.json<ApiErrorBody>({ error: { code: "INTERNAL", message: "internal error" } }, 500);
  });

  return app;
}
