import { DocumentAnalysisView } from "./document-analysis";
import { Alert, Card, EmptyState, Pagination, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import type { SessionUser } from "@/server/services/session";
import { listVerifiedOrgs } from "@/server/services/organization";
import { listAdminQueue, listHrQueue } from "@/server/services/verification";
import { ApiForm } from "./forms";
import { PAGE_SIZE, fmtDate, inr, load } from "./lib";
import { RiskSignals } from "./offer-views";

/** Uploads awaiting a decision. HR verifies or rejects; a platform admin reassigns or rejects unrouted ones. */
export async function ReviewQueue({
  user,
  mode,
  page,
  offset,
}: {
  user: SessionUser;
  mode: "HR" | "ADMIN";
  page: number;
  offset: number;
}) {
  const res = await load(async () => {
    const db = getDb();
    const q = { limit: PAGE_SIZE + 1, offset };
    const [items, orgs] = await Promise.all([
      mode === "HR" ? listHrQueue(db, user, q) : listAdminQueue(db, q),
      mode === "ADMIN" ? listVerifiedOrgs(db) : Promise.resolve([]),
    ]);
    return { items, orgs };
  });
  if (res.error !== undefined)
    return (
      <Alert tone="warning" title="The review queue is not available">
        {res.error}
      </Alert>
    );
  const items = res.data.items.slice(0, PAGE_SIZE);
  if (!items.length) return <EmptyState title="Nothing is waiting for review" />;
  return (
    <>
      <ul className="space-y-5">
        {items.map((it) => (
          <li key={it.id}>
            <Card aria-label={`Upload ${it.publicCode}`} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">
                    {it.roleTitle ?? "Role not extracted"}{" "}
                    <span className="font-mono text-base font-normal">({it.publicCode})</span>
                  </h2>
                  <p className="text-text-muted">
                    {it.candidateName ?? "Unknown candidate"} &middot;{" "}
                    {it.candidateEmail ?? "no email"} &middot; uploaded {fmtDate(it.createdAt)}
                  </p>
                </div>
                <StatusBadge status="PENDING_VERIFICATION" />
              </div>
              <p>
                Extracted CTC: {inr(it.ctcTotal)} (fixed {inr(it.ctcFixed)}, variable{" "}
                {inr(it.ctcVariable)})
                {it.extractionMethod === "AI" ? " \u00B7 read by AI, advisory only" : ""}
              </p>
              <details>
                <summary className="min-h-11 cursor-pointer font-semibold">
                  Risk signals and letter
                </summary>
                <div className="mt-2 space-y-2">
                  <RiskSignals signals={it.riskSignals} />
                  <DocumentAnalysisView report={it.analysisReport} />
                  {it.documentId ? (
                    <a href={`/api/documents/${it.documentId}`}>Open the uploaded letter (PDF)</a>
                  ) : null}
                </div>
              </details>
              {mode === "HR" ? (
                <details>
                  <summary className="min-h-11 cursor-pointer font-semibold">
                    Verify with confirmed compensation
                    <span className="sr-only"> for {it.publicCode}</span>
                  </summary>
                  <ApiForm
                    idSuffix={`-v-${it.id}`}
                    action={`/api/review/${it.id}/verify`}
                    submit="Verify upload"
                    target={`for ${it.publicCode}`}
                    success="Upload verified."
                    sumCheck
                    fields={[
                      {
                        name: "ctcTotal",
                        label: "Total CTC (INR)",
                        kind: "number",
                        required: true,
                        min: 1,
                        defaultValue: it.ctcTotal?.toString(),
                      },
                      {
                        name: "ctcFixed",
                        label: "Fixed (INR)",
                        kind: "number",
                        required: true,
                        min: 1,
                        defaultValue: it.ctcFixed?.toString(),
                      },
                      {
                        name: "ctcVariable",
                        label: "Variable (INR)",
                        kind: "number",
                        required: true,
                        min: 0,
                        defaultValue: it.ctcVariable?.toString(),
                      },
                      {
                        name: "roleTitle",
                        label: "Role title (optional correction)",
                        maxLength: 200,
                        defaultValue: it.roleTitle ?? undefined,
                      },
                    ]}
                  />
                </details>
              ) : (
                <details>
                  <summary className="min-h-11 cursor-pointer font-semibold">
                    Reassign to an organization
                    <span className="sr-only"> for {it.publicCode}</span>
                  </summary>
                  <ApiForm
                    idSuffix={`-r-${it.id}`}
                    action={`/api/admin/review/${it.id}/reassign`}
                    submit="Reassign"
                    target={`for ${it.publicCode}`}
                    success="Upload reassigned."
                    fields={[
                      {
                        name: "orgId",
                        label: "Verified organization",
                        kind: "select",
                        required: true,
                        options: res.data.orgs.map((o) => ({
                          value: o.id,
                          label: `${o.legalName} (${o.emailDomain})`,
                        })),
                      },
                    ]}
                  />
                </details>
              )}
              <details>
                <summary className="min-h-11 cursor-pointer font-semibold">
                  Reject with a reason
                  <span className="sr-only"> for {it.publicCode}</span>
                </summary>
                <ApiForm
                  idSuffix={`-x-${it.id}`}
                  action={`/api/review/${it.id}/reject`}
                  submit="Reject upload"
                  target={`for ${it.publicCode}`}
                  danger
                  success="Upload rejected."
                  fields={[
                    {
                      name: "reason",
                      label: "Reason (shown to the candidate)",
                      kind: "textarea",
                      required: true,
                      minLength: 10,
                      maxLength: 1000,
                      hint: "At least 10 characters.",
                    },
                  ]}
                />
              </details>
            </Card>
          </li>
        ))}
      </ul>
      <Pagination
        basePath={mode === "HR" ? "/hr/review" : "/admin/review"}
        page={page}
        hasNext={res.data.items.length > PAGE_SIZE}
      />
    </>
  );
}
