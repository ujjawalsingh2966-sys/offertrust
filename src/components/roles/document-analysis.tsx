import type { DocumentAnalysis } from "../../server/domain/document-analysis";
import { inr } from "./lib";

export function DocumentAnalysisView({ report }: { report: DocumentAnalysis | null | undefined }) {
  if (!report) return null;
  return (
    <section aria-label="Document evidence report" className="space-y-3">
      <h3 className="text-lg font-bold">Document evidence</h3>
      {report.provenance ? (
        <p>
          Extraction: {report.provenance.method.toLowerCase().replaceAll("_", " ")}
          {report.provenance.model ? ` (${report.provenance.model})` : ""}
          {report.provenance.cacheHit ? "; cached result" : ""}
          {report.provenance.failure
            ? `; fallback: ${report.provenance.failure.toLowerCase().replaceAll("_", " ")}`
            : ""}
          .
        </p>
      ) : null}
      <p>
        Extracted observations are advisory. The issuer or reviewer decides authenticity. Missing
        quotes mean the field was not located in extracted text.
      </p>
      <ul className="space-y-2">
        {report.evidence.map((item) => (
          <li key={item.field}>
            <strong>{item.field}</strong>: {item.value ?? "Not extracted"}
            {item.quote ? (
              <blockquote className="border-l-2 pl-3">
                {item.quote}
                <p className="text-sm">
                  {item.page ? `PDF page ${item.page}` : "OCR text; page unconfirmed"}
                </p>
              </blockquote>
            ) : (
              <p>No matching source quote.</p>
            )}
          </li>
        ))}
      </ul>
      {report.issuerComparison ? (
        <div>
          <h3 className="font-bold">Registered issuer comparison</h3>
          <p>
            {report.issuerComparison.status === "REGISTERED_RECORD"
              ? "Compared only with an issued record addressed to this candidate. This is a registry comparison; signature/file checks remain separate."
              : "No candidate-owned referenced issuer record available for field comparison."}
          </p>
          <ul>
            {report.issuerComparison.differences.map((item) => (
              <li key={item.field}>
                {item.field}: submitted {item.submitted ?? "unknown"}; registered{" "}
                {item.registered ?? "unknown"}.
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <h3 className="font-bold">Compensation reconciliation</h3>
      <p>
        Recurring annual components: {inr(report.compensation.recurringAnnual)}. Difference from
        stated annual CTC:{" "}
        {report.compensation.difference === null
          ? "Unknown"
          : report.compensation.difference.toLocaleString("en-IN")}{" "}
        rupees.
      </p>
      <ul>
        {(["total", "fixed", "variable", "equity", "joiningBonus"] as const).map((key) => (
          <li key={key}>
            {key}: {inr(report.compensation[key].amount)} (
            {report.compensation[key].period.toLowerCase().replaceAll("_", " ")}); annual:{" "}
            {inr(report.compensation[key].annual)}
          </li>
        ))}
      </ul>
      {report.compensation.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <p>
        {report.nearDuplicate
          ? "Similar text was found in this candidate's recent upload history. A re-save or shared template can explain this; it is not a fraud verdict."
          : "No near-duplicate flag in the bounded recent candidate history check."}
      </p>
    </section>
  );
}
