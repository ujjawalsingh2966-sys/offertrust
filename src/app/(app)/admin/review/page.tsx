import { PAGE_SIZE } from "@/components/roles/lib";
import { ReviewQueue } from "@/components/roles/review-queue";
import { PageHeader, pageParams } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "Unrouted uploads" };

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireRole(["PLATFORM_ADMIN"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  return (
    <>
      <PageHeader
        title="Unrouted uploads"
        description="Uploads that matched no verified organization. Reassign them or reject them."
      />
      <ReviewQueue user={user} mode="ADMIN" page={page} offset={offset} />
    </>
  );
}
