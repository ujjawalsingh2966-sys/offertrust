import { inr, load } from "@/components/roles/lib";
import { Alert, DataTable, EmptyState, PageHeader } from "@/components/ui";
import { env } from "@/server/env";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { getCompare } from "@/server/services/transparency";

export const metadata = { title: "Compare my offers" };

export const dynamic = "force-dynamic";

export default async function ComparePage() {
  const user = await requireRole(["CANDIDATE"]);
  const res = await load(() => getCompare(getDb(), user, env.K_THRESHOLD));
  return (
    <>
      <PageHeader
        title="Compare my offers"
        description="Your verified offers side by side. Role medians appear only when enough verified offers exist to protect privacy."
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load the comparison">
          {res.error}
        </Alert>
      ) : res.data.offers.length < 2 ? (
        <EmptyState title="You need at least two verified offers to compare">
          Verified offers appear here automatically.
        </EmptyState>
      ) : (
        <DataTable
          caption="Verified offers compared"
          rows={res.data.offers}
          rowKey={(o) => o.offerId}
          columns={[
            { header: "Company", rowHeader: true, render: (o) => o.company ?? "\u2014" },
            { header: "Role", render: (o) => o.role },
            { header: "Total CTC", render: (o) => inr(o.ctcTotal) },
            { header: "Fixed", render: (o) => inr(o.fixed) },
            { header: "Variable", render: (o) => inr(o.variable) },
            {
              header: "Fixed share",
              render: (o) => (o.fixedPercent == null ? "\u2014" : `${o.fixedPercent}%`),
            },
            {
              header: "Role median",
              render: (o) =>
                o.roleMedian === "NOT_ENOUGH_DATA" ? "Not enough data" : inr(o.roleMedian),
            },
          ]}
        />
      )}
    </>
  );
}
