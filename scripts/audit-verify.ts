import { getDb, dbReady } from "../src/server/db/client";
import { verifyAuditChain } from "../src/server/services/audit";

// Usage: npm run audit:verify (needs DATABASE_URL). Exit 0 = chain intact, 1 = broken.
await dbReady();
const r = await verifyAuditChain(getDb());
if (r.ok) {
  console.log(`chain OK (${r.count} events)`);
  process.exit(0);
}
console.error(`chain BROKEN at seq ${r.brokenSeq}`);
process.exit(1);
