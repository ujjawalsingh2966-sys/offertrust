import { AuditVerify } from "@/components/roles/audit-verify";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "Audit chain" };

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole(["PLATFORM_ADMIN"]);
  return (
    <>
      <PageHeader
        title="Audit chain"
        description="Re-computes every hash link to prove no audit entry was changed."
      />
      <AuditVerify />
    </>
  );
}
