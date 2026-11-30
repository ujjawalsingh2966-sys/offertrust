import { OrgOffers } from "@/components/roles/org-offers";
import { PAGE_SIZE } from "@/components/roles/lib";
import { PageHeader, pageParams } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "Company offer register" };

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireRole(["COMPANY_ADMIN"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  return (
    <>
      <PageHeader
        title="Offer register"
        description="Offers issued by your organization (read only)."
      />
      <OrgOffers user={user} basePath="/company/offers" page={page} offset={offset} />
    </>
  );
}
