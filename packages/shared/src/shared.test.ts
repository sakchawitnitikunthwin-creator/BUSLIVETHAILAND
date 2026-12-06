import { describe, expect, it } from "vitest";
import {
  ApiEnvSchema,
  EnvValidationError,
  gpsFreshness,
  parseEnv,
  RouteListQuery,
  WebEnvSchema,
} from "./index";

describe("gpsFreshness", () => {
  const now = new Date("2026-01-01T00:10:00Z");
  it.each([
    [0, "ONLINE"],
    [60, "ONLINE"],
    [61, "STALE"],
    [300, "STALE"],
    [301, "OFFLINE"],
  ])("age %ds -> %s", (age, expected) => {
    expect(gpsFreshness(new Date(now.getTime() - age * 1000), now)).toBe(expected);
  });
  it("treats an invalid timestamp as OFFLINE", () => {
    expect(gpsFreshness(new Date("nope"), now)).toBe("OFFLINE");
  });
});

describe("RouteListQuery", () => {
  it("applies defaults", () => {
    expect(RouteListQuery.parse({})).toEqual({ limit: 20, offset: 0 });
  });
  it("strips PostgREST filter syntax from search text", () => {
    expect(RouteListQuery.parse({ q: " 80,name.ilike.*(x)% " }).q).toBe("80 name.ilike. x");
  });
  it("rejects bad province codes, ids and limits", () => {
    expect(RouteListQuery.safeParse({ province: "Bangkok" }).success).toBe(false);
    expect(RouteListQuery.safeParse({ operator_id: "1" }).success).toBe(false);
    expect(RouteListQuery.safeParse({ limit: "500" }).success).toBe(false);
  });
});

describe("env validation", () => {
  const valid = { SUPABASE_URL: "https://x.supabase.co/", SUPABASE_ANON_KEY: "k".repeat(30) };
  it("parses and normalises API env", () => {
    const env = parseEnv("api", ApiEnvSchema, {
      ...valid,
      ALLOWED_ORIGINS: "https://a.example/, https://b.example",
    });
    expect(env.SUPABASE_URL).toBe("https://x.supabase.co");
    expect(env.ALLOWED_ORIGINS).toEqual(["https://a.example", "https://b.example"]);
    expect(env.ENVIRONMENT).toBe("development");
  });
  it("reports variable names but never values", () => {
    const secret = "super-secret-value";
    try {
      parseEnv("api", ApiEnvSchema, { SUPABASE_URL: secret, SUPABASE_ANON_KEY: "short" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      const message = (error as Error).message;
      expect(message).toContain("SUPABASE_URL");
      expect(message).toContain("SUPABASE_ANON_KEY");
      expect(message).not.toContain(secret);
    }
  });
  it("requires the Supabase web variables; API base URL defaults to same origin", () => {
    expect(WebEnvSchema.safeParse({}).success).toBe(false);
    const env = WebEnvSchema.parse({
      NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "k".repeat(30),
    });
    expect(env.NEXT_PUBLIC_API_BASE_URL).toBe("");
  });
});

describe("coordinates", () => {
  it("parses a pasted lat,lng pair without guessing", async () => {
    const { parseLatLng, isInThailandBounds } = await import("./domain");
    expect(parseLatLng("13.7563, 100.5018")).toEqual({ latitude: 13.7563, longitude: 100.5018 });
    expect(parseLatLng("(13.7563 100.5018)")).toEqual({ latitude: 13.7563, longitude: 100.5018 });
    for (const bad of ["", "13.7", "abc, def", "13.7, 100.5, 4", "13,7563, 100,5018"]) {
      expect(parseLatLng(bad)).toBeNull();
    }
    expect(isInThailandBounds(13.7563, 100.5018)).toBe(true);
    // Swapped latitude/longitude is rejected, not silently corrected.
    expect(isInThailandBounds(100.5018, 13.7563)).toBe(false);
    expect(isInThailandBounds(0, 0)).toBe(false);
  });
});
