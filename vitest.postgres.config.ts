import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["tests/postgres/**/*.test.ts"],
    hookTimeout: 60_000,
    testTimeout: 60_000,
    fileParallelism: false,
  },
});
