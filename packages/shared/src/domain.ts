import { z } from "zod";

// Mirrors the PostgreSQL enums in supabase/migrations. Keep both in sync.
export const OperatorStatus = z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"]);
export type OperatorStatus = z.infer<typeof OperatorStatus>;

export const MemberRole = z.enum(["OWNER", "ADMIN", "DISPATCHER", "VIEWER"]);
export type MemberRole = z.infer<typeof MemberRole>;

export const MemberStatus = z.enum(["INVITED", "ACTIVE", "SUSPENDED", "REMOVED"]);
export type MemberStatus = z.infer<typeof MemberStatus>;

export const RouteApplicationStatus = z.enum([
  "DRAFT",
  "SUBMITTED",
  "NEEDS_CHANGES",
  "APPROVED",
  "REJECTED",
]);
export type RouteApplicationStatus = z.infer<typeof RouteApplicationStatus>;

export const RouteStatus = z.enum(["DRAFT", "PUBLISHED", "SUSPENDED", "ARCHIVED"]);
export type RouteStatus = z.infer<typeof RouteStatus>;

export const TransportMode = z.enum([
  "BUS",
  "MINIBUS",
  "VAN",
  "SONGTHAEW",
  "BOAT",
  "RAIL",
  "OTHER",
]);
export type TransportMode = z.infer<typeof TransportMode>;

export const DirectionType = z.enum(["OUTBOUND", "INBOUND", "LOOP"]);
export type DirectionType = z.infer<typeof DirectionType>;

/** ISO 3166-2:TH subdivision code, e.g. "TH-10". */
export const ProvinceCode = z.string().regex(/^TH-[0-9]{2}$/);

export const Uuid = z.uuid();

// ------------------------------------------------------------------ GPS freshness
export const GpsFreshness = z.enum(["ONLINE", "STALE", "OFFLINE"]);
export type GpsFreshness = z.infer<typeof GpsFreshness>;

/** A position newer than this is ONLINE. */
export const GPS_ONLINE_MAX_AGE_SECONDS = 60;
/** A position newer than this (but older than ONLINE) is STALE; anything older is OFFLINE. */
export const GPS_STALE_MAX_AGE_SECONDS = 300;

export function gpsFreshness(recordedAt: Date, now: Date = new Date()): GpsFreshness {
  const ageSeconds = (now.getTime() - recordedAt.getTime()) / 1000;
  if (Number.isNaN(ageSeconds)) return "OFFLINE";
  if (ageSeconds <= GPS_ONLINE_MAX_AGE_SECONDS) return "ONLINE";
  if (ageSeconds <= GPS_STALE_MAX_AGE_SECONDS) return "STALE";
  return "OFFLINE";
}
