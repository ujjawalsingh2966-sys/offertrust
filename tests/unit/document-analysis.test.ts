import { expect, it } from "vitest";
import { reconcileCompensation } from "../../src/server/domain/compensation-report";
import {
  buildDocumentAnalysis,
  similarity,
  textIdentity,
} from "../../src/server/domain/document-analysis";
import { extractByRules } from "../../src/server/domain/rule-extractor";
it("annualizes explicit monthly pay and multi-year equity without recurring joining bonus", () => {
  const r = reconcileCompensation([
    "Annual CTC: INR 820000\nFixed pay: INR 50000 monthly\nVariable pay: INR 120000 per annum\nEquity grant: INR 400000 over 4 years\nJoining bonus: INR 50000",
  ]);
  expect(r.fixed.annual).toBe(600000);
  expect(r.equity.annual).toBe(100000);
  expect(r.joiningBonus.annual).toBeNull();
  expect(r.recurringAnnual).toBe(820000);
  expect(r.difference).toBe(0);
});
it("keeps missing periods/components unknown rather than inventing zeros", () => {
  const r = reconcileCompensation(["Fixed pay: INR 50000"]);
  expect(r.fixed.amount).toBe(50000);
  expect(r.fixed.annual).toBeNull();
  expect(r.recurringAnnual).toBeNull();
});
it("locates quotes on actual pages and refuses unsupported AI values", () => {
  const pages = ["Company: Example Labs\nRole: Engineer", "Annual CTC: INR 1200000"];
  const fields = extractByRules(pages.join("\n"));
  const r = buildDocumentAnalysis(pages, fields, "PDF_TEXT");
  expect(r.evidence.find((x) => x.field === "ctc")).toMatchObject({
    page: 2,
    quote: "Annual CTC: INR 1200000",
    located: true,
  });
  const fake = buildDocumentAnalysis(pages, { ...fields, ctc: 999999 }, "PDF_TEXT");
  expect(fake.evidence.find((x) => x.field === "ctc")).toMatchObject({
    page: null,
    quote: null,
    located: false,
  });
  expect(buildDocumentAnalysis(pages, fields, "OCR").evidence.every((x) => x.page === null)).toBe(
    true,
  );
});
it("recognizes resaves but does not call short generic headers near duplicates", () => {
  const text =
    "Dear candidate we are pleased to offer you the position of engineer at Example Labs starting next month with all employment conditions described below and the agreed annual compensation package attached here";
  expect(
    similarity(textIdentity(text), textIdentity(text.toUpperCase().replaceAll(" ", "  "))),
  ).toBe(1);
  expect(similarity(textIdentity("Offer Letter"), textIdentity("Offer Letter"))).toBe(0);
  expect(
    similarity(
      textIdentity(text),
      textIdentity(
        "unrelated material about marine biology reefs fish and underwater exploration ecosystems ocean currents research discoveries and aquatic conservation policy",
      ),
    ),
  ).toBeLessThan(0.2);
});

it("does not treat fixed CTC as the total or percentages as cash", () => {
  const report = reconcileCompensation([
    "Fixed CTC: INR 600000 per annum\nAnnual CTC: INR 720000\nVariable pay: up to 20%\nEquity grant: amount to be determined",
  ]);
  expect(report.total.annual).toBe(720000);
  expect(report.fixed.annual).toBe(600000);
  expect(report.variable.amount).toBeNull();
  expect(report.recurringAnnual).toBeNull();
  expect(reconcileCompensation(["Fixed pay: INR -5000 monthly"]).fixed.amount).toBeNull();
});
