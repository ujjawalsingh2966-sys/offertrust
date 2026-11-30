import { OfferDetailPage } from "@/components/roles/offer-detail-page";

export const metadata = { title: "Offer details" };

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OfferDetailPage id={(await params).id} />;
}
