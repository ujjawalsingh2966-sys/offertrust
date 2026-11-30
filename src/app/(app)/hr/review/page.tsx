import { PAGE_SIZE } from "@/components/roles/lib";
import { ReviewQueue } from "@/components/roles/review-queue";
import { PageHeader, pageParams } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "HR review queue" };

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireRole(["HR"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  return (
    <>
      <PageHeader
        title="Review queue"
        description="Letters candidates uploaded that name your organization. Confirm the pay or reject with a reason."
      />
      <ReviewQueue user={user} mode="HR" page={page} offset={offset} />
    </>
  );
}
