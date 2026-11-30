import { closeDb, dbReady, getDb } from "../src/server/db/client";
import { DEMO_PASSWORD, seedDemo } from "../src/server/db/seed";
// Usage: npm run seed. SEED_PASSWORD is required in production; local/CI fall back to the documented demo password.
const production = process.env.NODE_ENV === "production";
const password = process.env.SEED_PASSWORD || (production ? undefined : DEMO_PASSWORD);
if (!password) {
  console.error("SEED_PASSWORD is required when NODE_ENV=production");
  process.exit(1);
}
await dbReady();
const { seeded } = await seedDemo(getDb(), { password });
console.log(seeded ? "demo data seeded" : "demo data already present");
await closeDb();
