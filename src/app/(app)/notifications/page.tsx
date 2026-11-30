import { NotificationsPage } from "@/components/roles/notifications-page";

export const metadata = { title: "Notifications" };

export const dynamic = "force-dynamic";

export default function Page(p: { searchParams: Promise<{ page?: string }> }) {
  return <NotificationsPage basePath="/notifications" searchParams={p.searchParams} />;
}
