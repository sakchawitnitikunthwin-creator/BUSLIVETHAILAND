import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.test.ts"],
    globalSetup: ["./helpers/global-setup.ts"],
    // All files share one database; run them serially.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
