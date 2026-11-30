import { ConsentDecision } from "@/components/roles/consent-decision";
import { ActionButton } from "@/components/roles/forms";
import { PAGE_SIZE, fmtDateTime, load } from "@/components/roles/lib";
import {
  Alert,
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Pagination,
  StatusBadge,
  pageParams,
} from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listAccessLog, listConsentRequests } from "@/server/services/consent";
import { listOffers } from "@/server/services/offers";

export const metadata = { title: "Consent and access" };

export const dynamic = "force-dynamic";

const FIELD_LABEL: Record<string, string> = {
  company: "Company",
  role: "Role",
  ctc: "Total CTC",
  fixed: "Fixed pay",
  variable: "Variable pay",
  lifecycle_status: "Offer status",
  verification_status: "Verification status",
};
const names = (f: string[]) => f.map((x) => FIELD_LABEL[x] ?? x).join(", ") || "None";

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await requireRole(["CANDIDATE"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  const res = await load(async () => {
    const db = getDb();
    const [requests, log, verified] = await Promise.all([
      listConsentRequests(db, user),
      listAccessLog(db, user, { limit: PAGE_SIZE + 1, offset }),
      listOffers(db, user, { limit: 50, offset: 0, verificationStatus: "VERIFIED" }),
    ]);
    return { requests, log, verified };
  });
  if (res.error !== undefined)
    return (
      <>
        <PageHeader title="Consent and access" />
        <Alert tone="danger" title="Could not load consent data">
          {res.error}
        </Alert>
      </>
    );
  const { requests, log, verified } = res.data;
  const pending = requests.filter((r) => r.status === "PENDING");
  const grants = requests.filter((r) => r.grant?.status === "ACTIVE");
  const offerChoices = verified.map((o) => ({
    id: o.id,
    label: `${o.company ?? "Unknown"}: ${o.roleTitle ?? "Role"}`,
  }));
  return (
    <>
      <PageHeader
        title="Consent and access"
        description="Employers can only see compensation details you approve, for the offers and time you choose. You can revoke at any time."
      />
      <Alert tone="info" title="Privacy note">
        Employers can learn how many other verified offers you hold only when you are discoverable
        and they already issued you an offer. They never see more without your approval.
      </Alert>
      <section aria-labelledby="pending-h" className="mb-8 space-y-4">
        <h2 id="pending-h" className="text-xl font-bold">
          Requests waiting for you
        </h2>
        {pending.length === 0 ? (
          <EmptyState title="No pending requests" />
        ) : (
          pending.map((r) => (
            <Card key={r.id} aria-label={`Request from ${r.orgName}`} className="space-y-2">
              <p className="font-semibold">
                {r.orgName} ({r.hrName}) asks to see: {names(r.requestedFields)}
              </p>
              <p>Purpose: {r.purpose}</p>
              <p className="text-sm text-text-muted">
                Access would end {fmtDateTime(r.expiresAt)}.
              </p>
              <ConsentDecision
                requestId={r.id}
                orgName={r.orgName}
                fields={r.requestedFields.map((f) => ({ value: f, label: FIELD_LABEL[f] ?? f }))}
                offers={offerChoices}
              />
            </Card>
          ))
        )}
      </section>
      <section aria-labelledby="grants-h" className="mb-8 space-y-4">
        <h2 id="grants-h" className="text-xl font-bold">
          Active access
        </h2>
        <DataTable
          caption="Active consent grants"
          empty="No one currently has access."
          rows={grants}
          rowKey={(r) => r.id}
          columns={[
            { header: "Employer", rowHeader: true, render: (r) => `${r.orgName} (${r.hrName})` },
            { header: "Fields", render: (r) => names(r.grant!.grantedFields) },
            { header: "Offers shared", render: (r) => r.grant!.grantedOfferIds?.length ?? 0 },
            { header: "Ends", render: (r) => fmtDateTime(r.grant!.expiresAt) },
            {
              header: "Action",
              render: (r) => (
                <ActionButton
                  action={`/api/consent/grants/${r.grant!.id}/revoke`}
                  label="Revoke"
                  target={`access for ${r.orgName}`}
                  variant="danger"
                  success="Access revoked."
                  confirm={`Revoke access for ${r.orgName}?`}
                />
              ),
            },
          ]}
        />
      </section>
      <section aria-labelledby="log-h" className="space-y-2">
        <h2 id="log-h" className="text-xl font-bold">
          Who looked at my data
        </h2>
        <DataTable
          caption="Access history"
          empty="Nobody has accessed your data yet."
          rows={log.slice(0, PAGE_SIZE)}
          rowKey={(l) => l.id}
          columns={[
            { header: "When", rowHeader: true, render: (l) => fmtDateTime(l.createdAt) },
            { header: "Employer", render: (l) => `${l.orgName} (${l.hrName})` },
            {
              header: "Outcome",
              render: (l) => <StatusBadge status={l.outcome} />,
            },
            { header: "Fields shown", render: (l) => names(l.returnedFields) },
          ]}
        />
        <Pagination basePath="/candidate/consent" page={page} hasNext={log.length > PAGE_SIZE} />
      </section>
    </>
  );
}
