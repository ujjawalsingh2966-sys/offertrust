import { notFound } from "next/navigation";
import { Alert, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { getOffer } from "@/server/services/offers";
import { OfferDetail } from "./offer-views";
import { load } from "./lib";

/** Shared by /candidate/offers/[id] and /offers/[id] (notification links); the service scopes the read. */
export async function OfferDetailPage({ id }: { id: string }) {
  const user = await requireRole(["CANDIDATE", "HR", "COMPANY_ADMIN", "PLATFORM_ADMIN"]);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const res = await load(() => getOffer(getDb(), user, id));
  if (res.error === "Offer not found") notFound();
  const home =
    user.role === "CANDIDATE"
      ? "/candidate"
      : user.role === "HR"
        ? "/hr/offers"
        : user.role === "COMPANY_ADMIN"
          ? "/company/offers"
          : "/home";
  return (
    <>
      <PageHeader
        title="Offer details"
        actions={
          <LinkButton variant="secondary" href={home}>
            Back
          </LinkButton>
        }
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load this offer">
          {res.error}
        </Alert>
      ) : (
        <OfferDetail
          o={res.data}
          side={user.role === "CANDIDATE" ? "CANDIDATE" : user.role === "HR" ? "HR" : null}
        />
      )}
    </>
  );
}
