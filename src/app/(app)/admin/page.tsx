import { AuditVerify } from "@/components/roles/audit-verify";
import { fmtDateTime, load } from "@/components/roles/lib";
import { Alert, Card, DataTable, PageHeader, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { getAdminDashboard } from "@/server/services/dashboards";

export const metadata = { title: "Admin dashboard" };

export const dynamic = "force-dynamic";

const QUEUES = [
  ["pendingOrgs", "Organizations to verify", "/admin/orgs"],
  ["pendingUploads", "Unrouted uploads", "/admin/review"],
  ["openReports", "Open fraud reports", "/admin/reports"],
  ["openAppeals", "Open appeals", "/admin/appeals"],
] as const;

export default async function AdminHome() {
  const user = await requireRole(["PLATFORM_ADMIN"]);
  const res = await load(() => getAdminDashboard(getDb(), user));
  if (res.error !== undefined)
    return (
      <>
        <PageHeader title="Admin dashboard" />
        <Alert tone="danger" title="Could not load the dashboard">
          {res.error}
        </Alert>
      </>
    );
  const d = res.data;
  const tally = (o: Record<string, number>) => Object.entries(o).map(([k, n]) => ({ k, n }));
  return (
    <>
      <PageHeader
        title="Admin dashboard"
        description="Queues that need a decision, then platform totals."
      />
      <ul className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {QUEUES.map(([key, label, href]) => (
          <li key={key}>
            <Card aria-label={label}>
              <p className="text-3xl font-bold">{d.queues[key]}</p>
              <a href={href}>{label}</a>
            </Card>
          </li>
        ))}
      </ul>
      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <DataTable
          caption="Users by role"
          rows={tally(d.usersByRole)}
          rowKey={(r) => r.k}
          columns={[
            {
              header: "Role",
              rowHeader: true,
              render: (r) => r.k.replace(/_/g, " ").toLowerCase(),
            },
            { header: "Users", render: (r) => r.n },
          ]}
        />
        <DataTable
          caption="Offers by verification status"
          rows={tally(d.offersByVerificationStatus)}
          rowKey={(r) => r.k}
          columns={[
            { header: "Status", rowHeader: true, render: (r) => <StatusBadge status={r.k} /> },
            { header: "Offers", render: (r) => r.n },
          ]}
        />
      </div>
      <h2 className="mb-2 text-xl font-bold">Audit chain</h2>
      <AuditVerify />
      <h2 className="mb-2 mt-8 text-xl font-bold">Recent audit events</h2>
      <DataTable
        caption="Latest audit events"
        rows={d.recentAudit.map((r, i) => ({ ...r, i }))}
        rowKey={(r) => String(r.i)}
        columns={[
          { header: "When", rowHeader: true, render: (r) => fmtDateTime(r.createdAt) },
          { header: "Action", render: (r) => r.action },
        ]}
      />
    </>
  );
}
