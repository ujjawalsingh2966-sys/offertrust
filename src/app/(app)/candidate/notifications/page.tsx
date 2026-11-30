import { NotificationsPage } from "@/components/roles/notifications-page";

export const metadata = { title: "Candidate notifications" };

export const dynamic = "force-dynamic";

export default function Page(p: { searchParams: Promise<{ page?: string }> }) {
  return <NotificationsPage basePath="/candidate/notifications" searchParams={p.searchParams} />;
}
