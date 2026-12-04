// Rebuilds the local *plain PostgreSQL* test database (shim + migrations + seed) by running
// the db-tests global setup. For a full local Supabase stack use `supabase db reset` instead.
import { spawnSync } from "node:child_process";

const result = spawnSync(
  "pnpm",
  ["--filter", "@blt/db-tests", "exec", "vitest", "run", "-t", "migrations apply cleanly"],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
