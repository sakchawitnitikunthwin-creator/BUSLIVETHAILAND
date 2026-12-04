import { z } from "zod";

const httpUrl = z.url({ protocol: /^https?$/ }).transform((value) => value.replace(/\/+$/, ""));

/** Variables of the Cloudflare Worker API (wrangler vars / secrets). */
export const ApiEnvSchema = z.object({
  ENVIRONMENT: z.enum(["development", "preview", "production"]).default("development"),
  SUPABASE_URL: httpUrl,
  /** Public "anon"/publishable key. RLS is what protects the data, not this key. */
  SUPABASE_ANON_KEY: z.string().min(20),
  /** Comma-separated list of browser origins allowed by CORS. */
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter(Boolean),
    ),
});
export type ApiEnv = z.infer<typeof ApiEnvSchema>;

/** Variables inlined into the browser bundle. Must never contain a secret. */
export const WebEnvSchema = z.object({
  /** Empty string = same origin as the web app (single-Worker deployment). */
  NEXT_PUBLIC_API_BASE_URL: z.union([z.literal(""), httpUrl]).default(""),
  NEXT_PUBLIC_SUPABASE_URL: httpUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
});
export type WebEnv = z.infer<typeof WebEnvSchema>;

export class EnvValidationError extends Error {
  constructor(
    readonly scope: string,
    readonly issues: string[],
  ) {
    super(`Invalid ${scope} environment: ${issues.join("; ")}`);
    this.name = "EnvValidationError";
  }
}

/** Parses env and reports variable NAMES only — never values — so secrets cannot leak to logs. */
export function parseEnv<S extends z.ZodType>(
  scope: string,
  schema: S,
  input: unknown,
): z.infer<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issues = result.error.issues.map(
    (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
  );
  throw new EnvValidationError(scope, issues);
}
