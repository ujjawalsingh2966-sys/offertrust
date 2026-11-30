import { Alert, LinkButton, PageHeader } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "Company review queue" };

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole(["COMPANY_ADMIN"]);
  return (
    <>
      <PageHeader title="Review queue" />
      <Alert tone="info" title="Reviews are done by approved HR users">
        Uploaded letters naming your organization are verified or rejected by your approved HR
        members. Approve or revoke members to control who can review.
      </Alert>
      <LinkButton href="/company/members">Manage HR members</LinkButton>
    </>
  );
}
