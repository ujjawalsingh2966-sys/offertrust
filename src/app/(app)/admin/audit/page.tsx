import { AuditVerify } from "@/components/roles/audit-verify";
import { fmtDateTime } from "@/components/roles/lib";
import { DataTable, PageHeader, Pagination, pageParams } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listAuditEvents } from "@/server/services/audit";

export const metadata = { title: "Audit chain" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const actor = await requireRole(["PLATFORM_ADMIN"]);
  const { page, offset } = pageParams((await searchParams).page, 25);
  const events = await listAuditEvents(getDb(), actor, { limit: 26, offset });
  return (
    <>
      <PageHeader
        title="Audit chain"
        description="Inspect recorded actions and verify that the hash chain is intact."
      />
      <AuditVerify />
      <div className="mt-6">
        <DataTable
          caption="Recent audit events"
          rows={events.slice(0, 25)}
          rowKey={(row) => String(row.seq)}
          empty="No audit events yet."
          columns={[
            { header: "Entry", rowHeader: true, render: (row) => row.seq },
            { header: "When", render: (row) => fmtDateTime(row.createdAt) },
            { header: "Action", render: (row) => row.action },
            { header: "Actor role", render: (row) => row.actorRole ?? "System" },
            { header: "Record type", render: (row) => row.targetType ?? "System" },
          ]}
        />
      </div>
      <Pagination basePath="/admin/audit" page={page} hasNext={events.length > 25} />
    </>
  );
}
