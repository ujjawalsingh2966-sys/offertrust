import type { Metadata } from "next";
import { DataTable, Pagination, PageHeader, StatusBadge, pageParams } from "@/components/ui";
import { dbReady, getDb } from "@/server/db/client";
import { listPublic } from "@/server/services/blacklist";

export const metadata: Metadata = { title: "Public blacklist" };
export const dynamic = "force-dynamic";

const SIZE = 20;
const TYPE: Record<string, string> = {
  ORGANIZATION: "Organization",
  HR_USER: "HR user",
  CANDIDATE_USER: "Candidate",
};

export default async function BlacklistPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page, limit, offset } = pageParams((await searchParams).page, SIZE);
  await dbReady();
  const rows = await listPublic(getDb(), { limit: SIZE + 1, offset });
  const shown = rows.slice(0, limit);
  return (
    <>
      <PageHeader
        title="Public blacklist"
        description="Organizations and people listed after a substantiated fraud report. Individuals appear with masked names. Entries stay enforced while an appeal is decided."
      />
      <DataTable
        caption="Blacklisted parties"
        empty="No one is currently blacklisted."
        rows={shown}
        rowKey={(r) => `${r.targetType}-${r.name}-${r.listedAt.toISOString()}`}
        columns={[
          { header: "Name", rowHeader: true, render: (r) => r.name },
          { header: "Type", render: (r) => TYPE[r.targetType] ?? r.targetType },
          { header: "Category", render: (r) => r.category.replace(/_/g, " ").toLowerCase() },
          { header: "Listed on", render: (r) => r.listedAt.toISOString().slice(0, 10) },
          {
            header: "Status",
            render: (r) => (
              <StatusBadge status={r.status === "Under appeal" ? "UNDER_APPEAL" : "BLACKLISTED"} />
            ),
          },
        ]}
      />
      <Pagination basePath="/blacklist" page={page} hasNext={rows.length > SIZE} />
    </>
  );
}
