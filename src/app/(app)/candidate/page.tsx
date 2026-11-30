import { OfferCard } from "@/components/roles/offer-views";
import { PAGE_SIZE, load } from "@/components/roles/lib";
import { Alert, EmptyState, LinkButton, PageHeader, Pagination, pageParams } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { getOffer, listOffers } from "@/server/services/offers";

export const metadata = { title: "My offers" };

export const dynamic = "force-dynamic";

export default async function MyOffers({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await requireRole(["CANDIDATE"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  const res = await load(async () => {
    const db = getDb();
    const rows = await listOffers(db, user, { limit: PAGE_SIZE + 1, offset });
    const hasNext = rows.length > PAGE_SIZE;
    const full = await Promise.all(rows.slice(0, PAGE_SIZE).map((r) => getOffer(db, user, r.id)));
    return { full, hasNext };
  });
  return (
    <>
      <PageHeader
        title="My offers"
        description="Every offer linked to you, with whether it is verified and where it stands."
        actions={<LinkButton href="/candidate/upload">Upload a letter</LinkButton>}
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load your offers">
          {res.error}
        </Alert>
      ) : res.data.full.length === 0 ? (
        <EmptyState
          title="No offers yet"
          action={<LinkButton href="/candidate/upload">Upload an offer letter</LinkButton>}
        >
          Upload a letter you received and we will check it, or wait for an employer to issue one to
          your email.
        </EmptyState>
      ) : (
        <>
          <ul className="grid gap-4 lg:grid-cols-2">
            {res.data.full.map((o) => (
              <li key={o.id}>
                <OfferCard o={o} />
              </li>
            ))}
          </ul>
          <Pagination basePath="/candidate" page={page} hasNext={res.data.hasNext} />
        </>
      )}
    </>
  );
}
