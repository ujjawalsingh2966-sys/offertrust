import { inr, load } from "@/components/roles/lib";
import { Alert, Card, DataTable, PageHeader, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { institutions } from "@/server/db/schema/identity";
import { env } from "@/server/env";
import { requireRole } from "@/server/http/current-user";
import { getCoordinatorDashboard } from "@/server/services/dashboards";
import { eq } from "drizzle-orm";

export const metadata = { title: "Institution dashboard" };

export const dynamic = "force-dynamic";

function Funnel({
  title,
  data,
  order,
}: {
  title: string;
  data: Record<string, number>;
  order: string[];
}) {
  const rows = order.map((s) => ({ s, n: data[s] ?? 0 }));
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <DataTable
      caption={title}
      rows={rows}
      rowKey={(r) => r.s}
      columns={[
        { header: "Status", rowHeader: true, render: (r) => <StatusBadge status={r.s} /> },
        { header: "Offers", render: (r) => r.n },
        {
          header: "Share",
          render: (r) => (
            <div className="h-3 w-32 rounded-sm bg-border" aria-hidden="true">
              <div
                className="h-3 rounded-sm bg-primary"
                style={{ width: `${(r.n / max) * 100}%` }}
              />
            </div>
          ),
        },
      ]}
    />
  );
}

export default async function Coordinator() {
  const user = await requireRole(["PLACEMENT_COORDINATOR"]);
  const res = await load(async () => {
    const db = getDb();
    const [inst] = user.institutionId
      ? await db
          .select({ n: institutions.name })
          .from(institutions)
          .where(eq(institutions.id, user.institutionId))
      : [];
    return {
      inst: inst?.n ?? "your institution",
      d: await getCoordinatorDashboard(db, user, env.K_THRESHOLD),
    };
  });
  if (res.error !== undefined)
    return (
      <>
        <PageHeader title="Institution dashboard" />
        <Alert tone="danger" title="Could not load the dashboard">
          {res.error}
        </Alert>
      </>
    );
  const { inst, d } = res.data;
  return (
    <>
      <PageHeader
        title={`${inst}: offers dashboard`}
        description="Counts only. Individual compensation is never shown here."
      />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Funnel
          title="Offer status of verified offers"
          data={d.lifecycleFunnel}
          order={["OFFERED", "ACCEPTED", "JOINED", "DECLINED", "WITHDRAWN"]}
        />
        <Funnel
          title="Verification status of all offers"
          data={d.verificationFunnel}
          order={["VERIFIED", "PENDING_VERIFICATION", "REJECTED", "EXPIRED"]}
        />
      </div>
      <h2 className="mb-2 text-xl font-bold">Offers at your institution</h2>
      <DataTable
        caption="Offers by company and role"
        empty="No offers yet for your institution."
        rows={d.offers.slice(0, 50).map((o, i) => ({ ...o, i }))}
        rowKey={(o) => String(o.i)}
        columns={[
          { header: "Company", rowHeader: true, render: (o) => o.company ?? "Unmatched" },
          { header: "Role", render: (o) => o.role ?? "\u2014" },
          { header: "Verification", render: (o) => <StatusBadge status={o.verificationStatus} /> },
          { header: "Status", render: (o) => <StatusBadge status={o.lifecycleStatus} /> },
        ]}
      />
      <h2 className="mb-2 mt-8 text-xl font-bold">Pay by company and role</h2>
      <Card className="p-0">
        <DataTable
          caption="Median pay, shown only when enough offers exist"
          empty="Not enough data yet."
          rows={d.compensation}
          rowKey={(g) => `${g.company}|${g.role}`}
          columns={[
            { header: "Company", rowHeader: true, render: (g) => g.company },
            { header: "Role", render: (g) => g.role },
            { header: "Verified offers", render: (g) => g.verifiedOffers },
            {
              header: "Median CTC",
              render: (g) =>
                g.stats === "NOT_ENOUGH_DATA" ? "Not enough data" : inr(g.stats.median),
            },
          ]}
        />
      </Card>
    </>
  );
}
