import { rmSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export const DEMO_PASSWORD = "Demo@12345!";
// Fresh database per run: wiped here, then seeded by the webServer command before `next start`.
rmSync(".data/e2e", { recursive: true, force: true });

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  // Flows mutate shared seeded data (accept, consent, revoke), so specs run one at a time.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, ...devices["Desktop Chrome"], trace: "off" },
  webServer: {
    command: `npm run build && npm run seed && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 420_000,
    stdout: "pipe",
    env: {
      // Placeholders from .env.example; throwaway values, never reuse outside tests.
      NODE_ENV: "production",
      NEXT_DIST_DIR: ".next-e2e",
      APP_URL: `http://localhost:${PORT}`,
      DATABASE_URL: "pglite://./.data/e2e",
      DOCUMENT_ENCRYPTION_KEY: "NSW9EbgLX75ytTb0ZyTy9/oqc3s2XbXdITIAopt8DNY=",
      SIGNING_PRIVATE_KEY: "MC4CAQAwBQYDK2VwBCIEICfkYEYp2vDCOPBZObyZmxo62rB7vgGuokrA2YK5H555",
      CRON_SECRET: "e2e-cron-secret-0123456789",
      K_THRESHOLD: "5",
      SEED_PASSWORD: DEMO_PASSWORD,
    },
  },
});
