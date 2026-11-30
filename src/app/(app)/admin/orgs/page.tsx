import { ActionButton, ApiForm } from "@/components/roles/forms";
import { fmtDate, load } from "@/components/roles/lib";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listOrgsByStatus } from "@/server/services/organization";

export const metadata = { title: "Organizations to verify" };

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole(["PLATFORM_ADMIN"]);
  const res = await load(() => listOrgsByStatus(getDb(), "PENDING"));
  return (
    <>
      <PageHeader
        title="Organizations to verify"
        description="Check the domain proof before verifying."
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load organizations">
          {res.error}
        </Alert>
      ) : res.data.length === 0 ? (
        <EmptyState title="No organizations are waiting" />
      ) : (
        <ul className="space-y-4">
          {res.data.slice(0, 50).map((o) => (
            <li key={o.id}>
              <Card aria-label={o.legalName} className="space-y-2">
                <h2 className="text-lg font-bold">{o.legalName}</h2>
                <p>
                  Domain {o.emailDomain} &middot; applicant {o.applicantName ?? "unknown"} &middot;
                  applied {fmtDate(o.createdAt)}
                </p>
                <p>
                  DNS check: {o.dnsCheckResult ?? "not run"}
                  {o.website ? ` \u00B7 ${o.website}` : ""}
                </p>
                <ActionButton
                  action={`/api/admin/orgs/${o.id}/check-dns`}
                  label="Check DNS proof"
                  target={`for ${o.legalName}`}
                  success="DNS check completed. Review the result before making your decision."
                />
                <ActionButton
                  action={`/api/admin/orgs/${o.id}/verify`}
                  label="Verify organization"
                  target={`for ${o.legalName}`}
                  variant="primary"
                  success={`${o.legalName} verified.`}
                />
                <details>
                  <summary className="min-h-11 cursor-pointer font-semibold">
                    Reject with a reason
                    <span className="sr-only"> for {o.legalName}</span>
                  </summary>
                  <ApiForm
                    idSuffix={`-${o.id}`}
                    action={`/api/admin/orgs/${o.id}/reject`}
                    submit="Reject organization"
                    target={`for ${o.legalName}`}
                    danger
                    success="Organization rejected."
                    fields={[
                      {
                        name: "reason",
                        label: "Reason",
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
      )}
    </>
  );
}
