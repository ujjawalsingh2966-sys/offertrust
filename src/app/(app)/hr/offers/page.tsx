import { OrgOffers } from "@/components/roles/org-offers";
import { PAGE_SIZE } from "@/components/roles/lib";
import { LinkButton, PageHeader, pageParams } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "HR offer register" };

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireRole(["HR"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  return (
    <>
      <PageHeader
        title="Offer register"
        description="Every offer your organization issued, with its current status."
        actions={<LinkButton href="/hr/issue">Issue an offer</LinkButton>}
      />
      <OrgOffers user={user} basePath="/hr/offers" page={page} offset={offset} />
    </>
  );
}
