// Run: node scripts/gen-keys.ts   (Node 24 runs TypeScript directly). Paste the output into .env.local.
import { generateKeyPairSync, randomBytes } from "node:crypto";

const { privateKey } = generateKeyPairSync("ed25519");

console.log(`DOCUMENT_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`);
console.log(
  `SIGNING_PRIVATE_KEY=${privateKey.export({ type: "pkcs8", format: "der" }).toString("base64")}`,
);
console.log(`CRON_SECRET=${randomBytes(24).toString("hex")}`);
