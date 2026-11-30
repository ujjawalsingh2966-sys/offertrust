import { fmtDateTime, load } from "@/components/roles/lib";
import { Alert, Card, LinkButton, PageHeader, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { organizations } from "@/server/db/schema/organizations";
import { requireRole } from "@/server/http/current-user";
import { eq } from "drizzle-orm";

export const metadata = { title: "Company workspace" };

export const dynamic = "force-dynamic";

export default async function CompanyHome() {
  const user = await requireRole(["COMPANY_ADMIN"]);
  const res = await load(async () => {
    const [o] = await getDb()
      .select()
      .from(organizations)
      .where(eq(organizations.adminUserId, user.id));
    return o ?? null;
  });
  return (
    <>
      <PageHeader
        title="Company workspace"
        actions={<LinkButton href="/company/members">Manage HR members</LinkButton>}
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load your organization">
          {res.error}
        </Alert>
      ) : !res.data ? (
        <Alert tone="warning" title="No organization is linked to your account" />
      ) : (
        <Card className="space-y-3" aria-labelledby="org-h">
          <h2 id="org-h" className="text-xl font-bold">
            {res.data.legalName}
          </h2>
          <StatusBadge status={res.data.status} explain />
          <p>
            Email domain: <strong>{res.data.emailDomain}</strong>
          </p>
          {res.data.status === "REJECTED" && res.data.rejectionReason ? (
            <Alert tone="danger" title="Why it was rejected">
              {res.data.rejectionReason}
            </Alert>
          ) : null}
          {res.data.status === "PENDING" ? (
            <>
              <p>
                Publish this value as a DNS TXT record on <strong>{res.data.emailDomain}</strong> so
                an administrator can confirm you own the domain:
              </p>
              <p className="break-all rounded-md border border-border-strong p-2 font-mono">
                {`offertrust-verification=${res.data.dnsToken}`}
              </p>
              <p className="text-sm text-text-muted">
                Last DNS check: {res.data.dnsCheckResult ?? "not run"}{" "}
                {res.data.dnsCheckAt ? `at ${fmtDateTime(res.data.dnsCheckAt)}` : ""}
              </p>
            </>
          ) : null}
        </Card>
      )}
    </>
  );
}
