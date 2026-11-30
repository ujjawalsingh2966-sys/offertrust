import { getDb, dbReady } from "../src/server/db/client";
import { bootstrapAdmins } from "../src/server/services/auth";

// Usage: npm run bootstrap:admin (needs DATABASE_URL, BOOTSTRAP_ADMIN_EMAILS, BOOTSTRAP_ADMIN_PASSWORD).
const emails = (process.env.BOOTSTRAP_ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean);
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
if (!emails.length || !password) {
  console.error("BOOTSTRAP_ADMIN_EMAILS and BOOTSTRAP_ADMIN_PASSWORD are required");
  process.exit(1);
}
await dbReady();
const created = await bootstrapAdmins(getDb(), emails, password);
console.log(
  `platform admins created: ${created.length}, already present: ${emails.length - created.length}`,
);
process.exit(0);
