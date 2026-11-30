import { IssueOfferForm } from "@/components/roles/issue-offer-form";
import { load } from "@/components/roles/lib";
import { Alert, PageHeader } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { organizations } from "@/server/db/schema/organizations";
import { requireRole } from "@/server/http/current-user";
import { getApprovedHrOrgId } from "@/server/services/membership";
import { eq } from "drizzle-orm";

export const metadata = { title: "Issue an offer" };

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await requireRole(["HR"]);
  const res = await load(async () => {
    const db = getDb();
    const orgId = await getApprovedHrOrgId(db, user.id);
    if (!orgId) return null;
    const [o] = await db
      .select({ n: organizations.legalName })
      .from(organizations)
      .where(eq(organizations.id, orgId));
    return o?.n ?? null;
  });
  return (
    <>
      <PageHeader
        title="Issue an offer"
        description="Creates a signed letter and a verifiable offer code."
      />
      {res.error !== undefined || !res.data ? (
        <Alert tone="warning" title="You cannot issue offers yet">
          {res.error ?? "Your membership has not been approved by your company administrator."}
        </Alert>
      ) : (
        <IssueOfferForm orgName={res.data} />
      )}
    </>
  );
}
