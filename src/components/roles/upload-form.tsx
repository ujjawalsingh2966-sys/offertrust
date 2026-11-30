"use client";
import Link from "next/link";
import { useState } from "react";
import type { RiskSignalRecord } from "../../server/db/schema/offers";
import { Card, StatusBadge } from "../ui";
import { ApiForm } from "./forms";
import { RiskSignals } from "./offer-views";

type Outcome = {
  id: string;
  publicCode: string;
  status: string;
  riskSignals: RiskSignalRecord[];
  routedToOrganization: boolean;
  created: boolean;
  extractionMethod?: "AI" | "RULES" | null;
};

export function UploadForm() {
  const [r, setR] = useState<Outcome | null>(null);
  return (
    <div className="space-y-5">
      <ApiForm
        action="/api/uploads"
        multipart
        submit="Check this letter"
        success="Upload finished. See the result below."
        keepOnSuccess
        fields={[
          {
            name: "file",
            label: "Offer letter (PDF)",
            kind: "file",
            required: true,
            accept: "application/pdf",
            hint: "PDF only, up to 4 MB. Checking usually takes under 30 seconds.",
          },
        ]}
        onSuccess={(d) => setR(d as unknown as Outcome)}
      />
      {r ? (
        <Card aria-labelledby="upload-result" className="space-y-3">
          <h2 id="upload-result" className="text-lg font-bold">
            Result for {r.publicCode}
          </h2>
          <StatusBadge status={r.status} explain />
          {!r.created ? (
            <p className="text-sm text-text-muted">
              This letter was already on record, so nothing new was created.
            </p>
          ) : null}
          {r.routedToOrganization ? (
            <p>The issuing organization will review this letter. You will be notified.</p>
          ) : r.status === "PENDING_VERIFICATION" ? (
            <p>A platform reviewer will look at this letter. You will be notified.</p>
          ) : null}
          <p className="text-sm">
            Extraction:{" "}
            {r.extractionMethod === "AI"
              ? "AI-assisted (advisory)"
              : r.extractionMethod === "RULES"
                ? "Deterministic rules"
                : "Issuer record / deterministic identity check"}
            . Human and issuer checks determine authenticity.
          </p>
          <h3 className="font-semibold">Why</h3>
          <RiskSignals signals={r.riskSignals} />
          <Link href={`/candidate/offers/${r.id}`}>Open offer details</Link>
        </Card>
      ) : null}
    </div>
  );
}
