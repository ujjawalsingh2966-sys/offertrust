// Explicit trusted-operator action. Values come from secure process environment, never arguments.
import { getDb, dbReady, closeDb } from "../src/server/db/client";
import { archiveLegacySigningKey, setSigningKeyStatus } from "../src/server/services/signing-keys";
const [action, id] = process.argv.slice(2);
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL required");
if (!["archive", "retire", "revoke"].includes(action) || (action !== "archive" && !id))
  throw new Error("Usage: signing-keys archive | retire KEY_ID | revoke KEY_ID");
await dbReady();
try {
  const db = getDb();
  if (action === "archive") {
    if (!process.env.SIGNING_PRIVATE_KEY)
      throw new Error("Current signing key required before rotation");
    const result = await archiveLegacySigningKey(db, process.env.SIGNING_PRIVATE_KEY);
    console.log(JSON.stringify(result));
    if (result.remaining) process.exitCode = 1;
  } else {
    await setSigningKeyStatus(db, id, action === "retire" ? "RETIRED" : "REVOKED");
    console.log(JSON.stringify({ keyId: id, status: action }));
  }
} finally {
  await closeDb();
}
