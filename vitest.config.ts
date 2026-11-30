import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // PGlite start-up (WASM) plus migrations is slow when several test files boot it in parallel.
    hookTimeout: 60_000,
    testTimeout: 60_000,
    include: ["tests/**/*.test.ts"],
    exclude: ["tests/postgres/**"],
    coverage: {
      provider: "v8",
      include: ["src/server/**"],
      reporter: ["text", "lcov"],
      thresholds: { lines: 80, branches: 70 },
    },
  },
});
