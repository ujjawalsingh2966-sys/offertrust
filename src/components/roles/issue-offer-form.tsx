"use client";
import { useState } from "react";
import { Alert } from "../ui";
import { ApiForm } from "./forms";

export function IssueOfferForm({ orgName }: { orgName: string }) {
  const [done, setDone] = useState<{ code: string; id: string; doc?: string } | null>(null);
  return (
    <div className="max-w-2xl">
      <p className="mb-4">
        Issuing as <strong>{orgName}</strong>. The organization is fixed by your membership.
      </p>
      <ApiForm
        action="/api/offers"
        submit="Issue offer"
        success="Offer issued."
        sumCheck
        onSuccess={async (d) => {
          const id = String(d.id);
          setDone({ code: String(d.publicCode), id });
          const r = await fetch(`/api/offers/${id}`, { credentials: "same-origin" }).catch(
            () => null,
          );
          const doc = r?.ok ? ((await r.json()) as { documentId?: string }).documentId : undefined;
          setDone({ code: String(d.publicCode), id, doc });
        }}
        fields={[
          { name: "candidateName", label: "Candidate name", required: true, maxLength: 200 },
          {
            name: "candidateEmail",
            label: "Candidate email",
            kind: "email",
            required: true,
            maxLength: 254,
          },
          { name: "roleTitle", label: "Role title", required: true, maxLength: 200 },
          {
            name: "ctcTotal",
            label: "Total CTC (INR per year)",
            kind: "number",
            required: true,
            min: 1,
          },
          { name: "ctcFixed", label: "Fixed (INR)", kind: "number", required: true, min: 1 },
          {
            name: "ctcVariable",
            label: "Variable (INR)",
            kind: "number",
            required: true,
            min: 0,
            hint: "Fixed plus Variable must not exceed Total.",
          },
          { name: "joiningDate", label: "Joining date", kind: "date", required: true },
          { name: "validUntil", label: "Offer valid until", kind: "date", required: true },
          { name: "workLocation", label: "Work location (optional)", maxLength: 200 },
        ]}
      />
      {done ? (
        <div className="mt-4">
          <Alert tone="success" title={`Offer ${done.code} created`}>
            <a href={`/offers/${done.id}`}>View offer</a>
            {done.doc ? (
              <>
                {" · "}
                <a href={`/api/documents/${done.doc}`}>Download letter (PDF)</a>
              </>
            ) : null}
          </Alert>
        </div>
      ) : null}
    </div>
  );
}
