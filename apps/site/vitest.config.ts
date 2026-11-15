import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    fileParallelism: false,       // one Postgres database and one fake Foursquare
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
