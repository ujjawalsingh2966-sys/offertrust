import { fmtDateTime, inr, load } from "@/components/roles/lib";
import {
  Alert,
  Card,
  DataTable,
  EmptyState,
  LinkButton,
  PageHeader,
  StatusBadge,
} from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listConsentRequests, readSharedOffers } from "@/server/services/consent";

export const metadata = { title: "Consent requests" };

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  company: "Company",
  role: "Role",
  ctc: "Total CTC",
  fixed: "Fixed pay",
  variable: "Variable pay",
  lifecycle_status: "Offer status",
  verification_status: "Verification status",
};
const show = (k: string, v: unknown) =>
  ["ctc", "fixed", "variable"].includes(k) ? inr(v as number | null) : String(v ?? "\u2014");

export default async function Page() {
  const user = await requireRole(["HR"]);
  const db = getDb();
  const [reqs, shared] = await Promise.all([
    load(() => listConsentRequests(db, user)),
    load(() => readSharedOffers(db, user)),
  ]);
  return (
    <>
      <PageHeader
        title="Consent requests"
        actions={<LinkButton href="/hr/check">New request</LinkButton>}
      />
      {reqs.error !== undefined ? (
        <Alert tone="danger" title="Could not load requests">
          {reqs.error}
        </Alert>
      ) : (
        <DataTable
          caption="My consent requests"
          empty="You have not requested consent yet."
          rows={reqs.data}
          rowKey={(r) => r.id}
          columns={[
            { header: "Candidate", rowHeader: true, render: (r) => r.candidateName ?? "\u2014" },
            {
              header: "Fields",
              render: (r) => r.requestedFields.map((f) => LABEL[f] ?? f).join(", "),
            },
            {
              header: "Status",
              render: (r) => (
                <StatusBadge status={r.grant?.status === "REVOKED" ? "REVOKED" : r.status} />
              ),
            },
            { header: "Expires", render: (r) => fmtDateTime(r.expiresAt) },
          ]}
        />
      )}
      <h2 className="mb-3 mt-8 text-xl font-bold">Shared with me</h2>
      {shared.error !== undefined ? (
        <EmptyState title="No active consent">
          Approved requests appear here until they expire or the candidate revokes access.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {shared.data.shared.map((s) => (
            <li key={s.grantRef}>
              <Card aria-label={`Shared by ${s.candidateName}`} className="space-y-2">
                <p className="font-semibold">
                  {s.candidateName} &middot; access ends {fmtDateTime(s.expiresAt)}
                </p>
                {s.offers.map((o) => (
                  <dl
                    key={String(o.offerRef)}
                    className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-3"
                  >
                    {Object.entries(o.fields as Record<string, unknown>).map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-sm text-text-muted">{LABEL[k] ?? k}</dt>
                        <dd>{show(k, v)}</dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
