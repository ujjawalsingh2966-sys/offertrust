// Reproducible synthetic checks in a new in-memory database. Never uses a deployment DB.
import { generateKeyPairSync, randomBytes, createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
Object.assign(process.env, { NODE_ENV: "test" });
process.env.APP_URL = "http://localhost:3000";
process.env.DOCUMENT_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_PRIVATE_KEY = generateKeyPairSync("ed25519")
  .privateKey.export({ type: "pkcs8", format: "der" })
  .toString("base64");
const { PDFDocument, StandardFonts } = await import("pdf-lib");
const { eq } = await import("drizzle-orm");
const { createTestDb, makeUser, makeOrg } = await import("../tests/helpers/test-db");
const { schema } = await import("../src/server/db/client");
const { issueOffer } = await import("../src/server/services/offers");
const { publicVerify } = await import("../src/server/services/verify");
const { processUpload } = await import("../src/server/services/upload");
const { loadDocument } = await import("../src/server/services/document");
const { setSigningKeyStatus } = await import("../src/server/services/signing-keys");
const { reconcileCompensation } = await import("../src/server/domain/compensation-report");
const t = await createTestDb();
const now = new Date("2026-12-01T06:00:00Z");
const results: Array<{
  name: string;
  expected: string;
  observed: string;
  passed: boolean;
  elapsedMs: number;
}> = [];
async function record(name: string, expected: string, fn: () => Promise<string>) {
  const start = performance.now();
  const observed = await fn();
  results.push({
    name,
    expected,
    observed,
    passed: expected === observed,
    elapsedMs: Math.round(performance.now() - start),
  });
}
async function pdf(lines: string[], tag: string) {
  const doc = await PDFDocument.create();
  doc.setSubject(tag);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage();
  lines.forEach((line, i) => page.drawText(line, { x: 30, y: 750 - i * 25, font, size: 10 }));
  return doc.save();
}
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
try {
  const candidate = await makeUser(t.db, {
    fullName: "Fictional Candidate",
    email: "candidate@fictional.example",
  });
  const other = await makeUser(t.db, {
    fullName: "Fictional Other",
    email: "other@fictional.example",
  });
  const hr = await makeUser(t.db, { role: "HR", email: "hr@fictional.example" });
  const org = await makeOrg(t.db, {
    status: "VERIFIED",
    legalName: "Fictional Labs",
    emailDomain: "fictional.example",
  });
  await t.db
    .insert(schema.orgMemberships)
    .values({ orgId: org.id, userId: hr.id, status: "APPROVED" });
  const issued = await issueOffer(
    t.db,
    hr,
    {
      candidateEmail: candidate.email,
      candidateName: candidate.fullName,
      roleTitle: "Engineer",
      ctcTotal: 1200000,
      ctcFixed: 1000000,
      ctcVariable: 200000,
      joiningDate: "2028-01-01",
      validUntil: "2030-01-01",
    },
    now,
  );
  const [row] = await t.db.select().from(schema.offers).where(eq(schema.offers.id, issued.id));
  const original = await loadDocument(t.db, row.documentId!);
  if (!original) throw new Error("Synthetic document missing");
  await record(
    "issuer-generated exact bytes",
    "VERIFIED",
    async () =>
      (
        await publicVerify(
          t.db,
          { sha256: sha(original.bytes), code: issued.publicCode },
          undefined,
          now,
        )
      ).status,
  );
  const changed = await pdf(
    ["FICTIONAL TEST LETTER", `Offer Code: ${issued.publicCode}`, "Annual CTC: INR 9900000"],
    "changed",
  );
  await record(
    "registered code with changed PDF bytes",
    "CODE_HASH_MISMATCH",
    async () =>
      (await publicVerify(t.db, { sha256: sha(changed), code: issued.publicCode }, undefined, now))
        .status,
  );
  await record(
    "different candidate reuses exact issued PDF",
    "REJECTED",
    async () => (await processUpload(t.db, other, original.bytes)).status,
  );
  await record(
    "candidate submits altered issued-code PDF",
    "REJECTED",
    async () => (await processUpload(t.db, candidate, changed)).status,
  );
  const lines = [
    "FICTIONAL BENCHMARK - NOT A REAL OFFER",
    "Company: Fictional Labs",
    "Role: Engineer",
    "Annual CTC: INR 720000",
    "Fixed pay: INR 50000 monthly",
    "Variable pay: INR 120000 per annum",
    "Dear Fictional Candidate, these are synthetic employment terms.",
    "This letter is used to check a legitimate shared template and human review.",
  ];
  const first = await pdf(lines, "first save");
  const second = await pdf(lines, "second save");
  await record(
    "unregistered native letter stays in review",
    "PENDING_VERIFICATION",
    async () => (await processUpload(t.db, candidate, first)).status,
  );
  await record("legitimate re-save is advisory, not rejection", "ADVISORY_PENDING", async () => {
    const out = await processUpload(t.db, candidate, second);
    const [o] = await t.db.select().from(schema.offers).where(eq(schema.offers.id, out.id));
    return out.status === "PENDING_VERIFICATION" && o.analysisReport?.nearDuplicate
      ? "ADVISORY_PENDING"
      : out.status;
  });
  const outage = await pdf([...lines, "Provider outage fixture"], "provider double");
  await record("provider double outage falls back to rules", "RULES_PROVIDER_ERROR", async () => {
    const out = await processUpload(t.db, candidate, outage, {
      gemini: {
        apiKey: "fictional-double-only",
        model: "test-double",
        client: {
          generate: async () => {
            throw new Error("synthetic outage");
          },
        },
      },
    });
    const [o] = await t.db.select().from(schema.offers).where(eq(schema.offers.id, out.id));
    return `${out.extractionMethod}_${o.analysisReport?.provenance.failure}`;
  });
  await record("unknown pay periods are not annualized", "UNKNOWN", async () =>
    reconcileCompensation(["Fixed pay: INR 50000"]).fixed.annual === null ? "UNKNOWN" : "ASSUMED",
  );
  await t.db
    .update(schema.offers)
    .set({ signature: "invalid" })
    .where(eq(schema.offers.id, issued.id));
  await record(
    "invalid signature cannot verify",
    "INTEGRITY_FAILED",
    async () => (await publicVerify(t.db, { code: issued.publicCode }, undefined, now)).status,
  );
  await t.db
    .update(schema.offers)
    .set({ signature: row.signature })
    .where(eq(schema.offers.id, issued.id));
  await setSigningKeyStatus(t.db, row.signingKeyId!, "REVOKED");
  await record(
    "revoked key cannot verify",
    "KEY_REVOKED",
    async () => (await publicVerify(t.db, { code: issued.publicCode }, undefined, now)).status,
  );
  console.log(
    JSON.stringify(
      {
        schemaVersion: 1,
        recordedAt: new Date().toISOString(),
        corpus: "small deterministic fictional development corpus; no holdout",
        database: "new in-memory PGlite",
        provider: "one explicitly mocked outage; no live AI requests",
        scope: "behavior checks, not extraction accuracy or production performance",
        results,
        allExpected: results.every((x) => x.passed),
      },
      null,
      2,
    ),
  );
  if (results.some((x) => !x.passed)) process.exitCode = 1;
} finally {
  await t.close();
}
