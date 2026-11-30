import Link from "next/link";
import { Alert, DataTable, Pagination, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import type { SessionUser } from "@/server/services/session";
import { listOffers } from "@/server/services/offers";
import { PAGE_SIZE, fmtDate, inr, load } from "./lib";
import { TransitionButtons } from "./offer-views";

/** Org offer register: HR can change status, Company_Admin reads only. */
export async function OrgOffers({
  user,
  basePath,
  page,
  offset,
}: {
  user: SessionUser;
  basePath: string;
  page: number;
  offset: number;
}) {
  const res = await load(() => listOffers(getDb(), user, { limit: PAGE_SIZE + 1, offset }));
  if (res.error !== undefined)
    return (
      <Alert tone="warning" title="The register is not available">
        {res.error}
      </Alert>
    );
  return (
    <>
      <DataTable
        caption="Offers issued by your organization"
        empty="No offers yet."
        rows={res.data.slice(0, PAGE_SIZE)}
        rowKey={(o) => o.id}
        columns={[
          {
            header: "Code",
            rowHeader: true,
            render: (o) => <Link href={`/offers/${o.id}`}>{o.publicCode}</Link>,
          },
          { header: "Candidate", render: (o) => o.candidateEmail ?? "\u2014" },
          { header: "Role", render: (o) => o.roleTitle ?? "\u2014" },
          { header: "CTC", render: (o) => inr(o.ctcTotal) },
          { header: "Verification", render: (o) => <StatusBadge status={o.verificationStatus} /> },
          { header: "Status", render: (o) => <StatusBadge status={o.lifecycleStatus} /> },
          { header: "Valid until", render: (o) => fmtDate(o.validUntil) },
          {
            header: "Update",
            render: (o) =>
              user.role === "HR" ? (
                <TransitionButtons o={o} side="HR" />
              ) : (
                <span className="text-text-muted">Read only</span>
              ),
          },
        ]}
      />
      <Pagination basePath={basePath} page={page} hasNext={res.data.length > PAGE_SIZE} />
    </>
  );
}
