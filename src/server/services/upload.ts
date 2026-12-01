import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { users } from "../db/schema/identity";
import { blacklistEntries } from "../db/schema/fraud";
import { offers, offerStatusHistory, type RiskSignalRecord } from "../db/schema/offers";
import { orgMemberships, organizations } from "../db/schema/organizations";
import { reconcileCompensation } from "../domain/compensation-report";
import {
  buildDocumentAnalysis,
  similarity,
  type ExtractionProvenance,
} from "../domain/document-analysis";
import { generateOfferCode } from "../domain/offer-code";
import { detectMetadataTampering, detectWhiteout } from "../domain/pdf-forensics";
import { FREE_EMAIL_DOMAINS } from "../domain/risk-patterns";
import { analyzeRisk, makeRiskSignal, type RiskSignal } from "../domain/risk-signals";
import { extractByRules } from "../domain/rule-extractor";
import { AppError } from "../http/errors";
import { DEFAULT_GEMINI_MODEL, type GeminiDeps } from "../integrations/gemini-extractor";
import { PDF_MAX_BYTES, PdfTextError, extractPdfPages } from "../integrations/pdf-text";
import { appendAudit } from "./audit";
import { assertNotBlacklisted } from "./blacklist-guard";
import { extractWithCache } from "./extraction-cache";
import { storeDocument } from "./document";
import { notify } from "./notification";

export type UploadActor = { id: string; email: string };
export type UploadOutcome = {
  id: string;
  publicCode: string;
  status: "VERIFIED" | "PENDING_VERIFICATION" | "REJECTED" | "EXPIRED";
  source: "ISSUED" | "UPLOADED";
  riskSignals: RiskSignalRecord[];
  extractionMethod: "AI" | "RULES" | null;
  routedToOrganization: boolean;
  /** False when an earlier record is returned (idempotent re-upload or link to the issued offer). */
  created: boolean;
};

const INT_MAX = 2_147_483_647;
const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();
const sameOrSub = (d: string, parent: string) => d === parent || d.endsWith(`.${parent}`);
// Mirrors normalizeName in risk-signals (not exported there).
const normName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:private|pvt|limited|ltd|llp|inc|corp|corporation|co|company)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const toOutcome = (o: typeof offers.$inferSelect, created: boolean): UploadOutcome => ({
  id: o.id,
  publicCode: o.publicCode,
  status: o.verificationStatus,
  source: o.source,
  riskSignals: o.riskSignals ?? [],
  extractionMethod: o.extractionMethod,
  routedToOrganization: o.orgId !== null,
  created,
});

/**
 * Pipeline of Requirements 15-16, 22. AI output is advisory: it only fills fields and can never set the status.
 * shortcut: loads all VERIFIED organizations to route in memory, switch to an indexed lookup past a few thousand.
 */
export async function processUpload(
  db: Db,
  actor: UploadActor,
  bytes: Uint8Array,
  deps: { gemini?: GeminiDeps } = {},
): Promise<UploadOutcome> {
  if (bytes.length > PDF_MAX_BYTES)
    throw new AppError("PAYLOAD_TOO_LARGE", "File is larger than 4 MB");
  if (bytes.length < 5 || Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    throw new AppError("VALIDATION_ERROR", "File must be a PDF");
  }
  await assertNotBlacklisted(db, { type: "USER", id: actor.id });
  const hash = createHash("sha256").update(bytes).digest("hex");
  const email = actor.email.trim().toLowerCase();

  const sameHash = await db
    .select()
    .from(offers)
    .where(eq(offers.letterHash, hash))
    .orderBy(asc(offers.createdAt));
  const mine = sameHash.filter(
    (o) => o.candidateId === actor.id || o.candidateEmail?.toLowerCase() === email,
  );
  const issuedMine = mine.find((o) => o.source === "ISSUED");
  if (issuedMine) {
    // Link a not-yet-claimed issued offer to this candidate; no new row.
    if (!issuedMine.candidateId) {
      await db.update(offers).set({ candidateId: actor.id }).where(eq(offers.id, issuedMine.id));
    }
    return toOutcome(issuedMine, false);
  }
  if (mine[0]) return toOutcome(mine[0], false);

  let text: string;
  let pages: string[];
  let textSource: "PDF_TEXT" | "OCR" = "PDF_TEXT";
  try {
    pages = await extractPdfPages(bytes);
    text = pages.join("\n");
  } catch (e) {
    if (e instanceof PdfTextError)
      throw new AppError("VALIDATION_ERROR", "File is not a readable PDF");
    throw e;
  }
  if (text.trim().length < 50) {
    const { ocrPdfBytes } = await import("../integrations/ocr");
    const ocrText = await ocrPdfBytes(bytes);
    if (ocrText.length > text.trim().length) {
      text = ocrText;
      pages = [ocrText];
      textSource = "OCR";
    }
  }
  const rules = extractByRules(text);

  // Hash-based and code-based critical verdicts. Each stores the upload as REJECTED with its reason.
  let verdict: RiskSignal | null = null;
  const earlier = sameHash[0];
  if (earlier) {
    verdict = makeRiskSignal(
      "DUPLICATE_OF_OTHER_CANDIDATE",
      "This exact letter was already issued to or uploaded by a different candidate.",
    );
  } else if (rules.offerCode) {
    const [issued] = await db
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.publicCode, rules.offerCode), eq(offers.source, "ISSUED")));
    verdict = makeRiskSignal(
      "ISSUER_RECORD_MISMATCH",
      issued
        ? `The letter cites Offer Code ${rules.offerCode}, but its content does not match the letter the issuer registered.`
        : `The letter cites Offer Code ${rules.offerCode}, but no issuer registered that code.`,
    );
  }
  let signals: RiskSignal[] = verdict ? [verdict] : [];
  let method: "AI" | "RULES" | null = null;
  let model: string | null = null;
  let fields = rules;
  let routedOrgId: string | null = null;
  const provenance: ExtractionProvenance = {
    method: "NOT_NEEDED",
    model: null,
    cacheHit: false,
    failure: null,
  };
  if (!verdict) {
    provenance.method = "RULES";
    provenance.failure = deps.gemini?.apiKey ? null : "NOT_CONFIGURED";
    const ai = deps.gemini?.apiKey
      ? await extractWithCache(db, bytes, hash, {
          ...deps.gemini,
          onFailure: (reason) => {
            provenance.failure = reason;
          },
        })
      : null;
    if (ai) {
      method = "AI";
      model = deps.gemini?.model || DEFAULT_GEMINI_MODEL;
      provenance.method = "AI";
      provenance.model = model;
      provenance.cacheHit = ai.cacheHit ?? false;
      fields = {
        ...rules,
        ...ai.extraction,
        issuerEmails: [...new Set([...rules.issuerEmails, ...ai.extraction.issuerEmails])],
      };
    } else method = "RULES";

    const pay = reconcileCompensation(pages!);
    if (pay.fixed.annual !== null && fields.fixed === pay.fixed.amount)
      fields.fixed = pay.fixed.annual;
    if (pay.variable.annual !== null && fields.variable === pay.variable.amount)
      fields.variable = pay.variable.annual;
    if (pay.total.annual !== null && fields.ctc === pay.total.amount) fields.ctc = pay.total.annual;

    const verified = await db
      .select()
      .from(organizations)
      .where(eq(organizations.status, "VERIFIED"));
    const issuerDomains = fields.issuerEmails
      .filter((e) => e.toLowerCase() !== email)
      .map(domainOf);
    const company = fields.companyName ? normName(fields.companyName) : "";
    const matched =
      verified.find((o) => issuerDomains.some((d) => sameOrSub(d, o.emailDomain.toLowerCase()))) ??
      (company ? verified.find((o) => normName(o.legalName) === company) : undefined);

    const enforced = await db
      .select({ domain: organizations.emailDomain, name: organizations.legalName })
      .from(blacklistEntries)
      .innerJoin(organizations, eq(organizations.id, blacklistEntries.subjectId))
      .where(
        and(
          eq(blacklistEntries.subjectType, "ORGANIZATION"),
          inArray(blacklistEntries.status, ["ACTIVE", "UNDER_APPEAL"]),
        ),
      );
    signals = analyzeRisk({
      letterText: text,
      extraction: fields,
      uploaderEmail: email,
      matchedOrg: matched && { emailDomain: matched.emailDomain, legalName: matched.legalName },
      blacklistedOrgIdentifiers: {
        domains: enforced.map((e) => e.domain),
        names: enforced.map((e) => e.name),
      },
      freeEmailDomains: [...FREE_EMAIL_DOMAINS],
    });
    if (await detectMetadataTampering(bytes)) {
      signals.push(
        makeRiskSignal(
          "METADATA_TAMPERING",
          "PDF metadata shows suspicious post-creation editing or an anonymized author.",
        ),
      );
    }
    if (await detectWhiteout(bytes)) {
      signals.push(
        makeRiskSignal(
          "WHITEOUT_DETECTED",
          "PDF contains white-filled annotations that may obscure original text.",
        ),
      );
    }
    routedOrgId = matched?.id ?? null;
  }

  const analysisReport = buildDocumentAnalysis(pages!, fields, textSource, provenance);
  analysisReport.issuerComparison.status = rules.offerCode ? "UNAVAILABLE" : "NO_REFERENCE";
  if (rules.offerCode) {
    const [registered] = await db
      .select()
      .from(offers)
      .where(
        and(
          eq(offers.source, "ISSUED"),
          eq(offers.publicCode, rules.offerCode),
          sql`(${offers.candidateId} = ${actor.id} OR lower(${offers.candidateEmail}) = ${email})`,
        ),
      )
      .limit(1);
    if (registered) {
      analysisReport.issuerComparison.status = "REGISTERED_RECORD";
      analysisReport.issuerComparison.differences = [
        { field: "roleTitle", registered: registered.roleTitle, submitted: fields.roleTitle },
        { field: "ctc", registered: registered.ctcTotal, submitted: fields.ctc },
        { field: "fixed", registered: registered.ctcFixed, submitted: fields.fixed },
        { field: "variable", registered: registered.ctcVariable, submitted: fields.variable },
      ].filter((x) => x.registered !== x.submitted);
    }
  }
  // Bound the candidate-local scan. Never disclose another candidate's text or identity.
  const previous = await db
    .select({ report: offers.analysisReport })
    .from(offers)
    .where(eq(offers.candidateId, actor.id))
    .orderBy(desc(offers.createdAt))
    .limit(20);
  analysisReport.nearDuplicate = previous.some(
    ({ report }) => report && similarity(analysisReport.identity, report.identity) >= 0.8,
  );

  const critical = signals.filter((s) => s.severity === "CRITICAL");
  const status = critical.length ? "REJECTED" : "PENDING_VERIFICATION";
  const routed = status === "PENDING_VERIFICATION" ? routedOrgId : null;

  // The offers CHECK rejects inconsistent or oversized amounts; keep the signal, drop the columns.
  const comp = [fields.ctc, fields.fixed, fields.variable];
  const compOk =
    comp.every((n) => n === null || (Number.isSafeInteger(n) && n >= 0 && n <= INT_MAX)) &&
    (comp.some((n) => n === null) ||
      (fields.fixed! > 0 && fields.ctc! > 0 && fields.fixed! + fields.variable! <= fields.ctc!));
  const joining =
    fields.joiningDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(fields.joiningDate) &&
    !Number.isNaN(Date.parse(fields.joiningDate))
      ? fields.joiningDate
      : null;

  return db.transaction(async (tx) => {
    // Serialize only the commit phase, never the OCR/model call. A retry that
    // lost the race returns the already committed receipt without orphan storage.
    await tx.execute(sql`select id from ${users} where id = ${actor.id} for update`);
    const [existing] = await tx
      .select()
      .from(offers)
      .where(and(eq(offers.candidateId, actor.id), eq(offers.letterHash, hash)))
      .orderBy(asc(offers.createdAt))
      .limit(1);
    if (existing) return toOutcome(existing, false);
    const doc = await storeDocument(tx, { bytes, mime: "application/pdf", kind: "OFFER_LETTER" });
    const [row] = await tx
      .insert(offers)
      .values({
        // shortcut: no retry on the (2^40) code collision, add one if volume grows.
        publicCode: generateOfferCode(new Date().getUTCFullYear()),
        orgId: routed,
        candidateId: actor.id,
        candidateEmail: actor.email,
        roleTitle: fields.roleTitle,
        ctcTotal: compOk ? fields.ctc : null,
        ctcFixed: compOk ? fields.fixed : null,
        ctcVariable: compOk ? fields.variable : null,
        joiningDate: joining,
        verificationStatus: status,
        source: "UPLOADED",
        documentId: doc.id,
        letterHash: hash,
        extractionMethod: method,
        extractionModel: model,
        analysisReport,
        riskSignals: signals,
        referencedCode: rules.offerCode,
        rejectionReason: critical.length ? critical.map((s) => s.explanation).join(" ") : null,
      })
      .returning();
    await tx.insert(offerStatusHistory).values({
      offerId: row.id,
      newStatus: status,
      actorUserId: actor.id,
      note: "Uploaded by candidate",
    });
    if (earlier && verdict?.code === "DUPLICATE_OF_OTHER_CANDIDATE") {
      // Attach the signal to the earlier record without changing its status (16.4).
      const prev = earlier.riskSignals ?? [];
      if (!prev.some((s) => s.code === verdict.code)) {
        await tx
          .update(offers)
          .set({ riskSignals: [...prev, verdict] })
          .where(eq(offers.id, earlier.id));
      }
    }
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: "CANDIDATE",
      action: "UPLOAD_PROCESSED",
      targetType: "OFFER",
      targetId: row.id,
      metadata: {
        status,
        extractionMethod: method,
        signals: signals.map((s) => s.code),
        routedOrgId: routed,
      },
    });
    await notify(tx, {
      userId: actor.id,
      type: "UPLOAD_RESULT",
      title:
        status === "REJECTED"
          ? "Your uploaded letter was rejected"
          : "Your uploaded letter is awaiting review",
      body: critical.map((s) => s.explanation).join(" ") || undefined,
      link: `/candidate/offers/${row.id}`,
    });
    if (routed) {
      const hr = await tx
        .select({ userId: orgMemberships.userId })
        .from(orgMemberships)
        .where(and(eq(orgMemberships.orgId, routed), eq(orgMemberships.status, "APPROVED")));
      for (const m of hr) {
        await notify(tx, {
          userId: m.userId,
          type: "REVIEW_REQUESTED",
          title: "An uploaded offer letter needs review",
          link: "/hr/review",
        });
      }
    }
    return toOutcome(row, true);
  });
}
