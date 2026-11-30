import Link from "next/link";
import { Alert, EmptyState, PageHeader, Pagination, pageParams } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listNotifications } from "@/server/services/notification";
import { ActionButton } from "./forms";
import { PAGE_SIZE, fmtDateTime, load } from "./lib";

const safeLink = (l: unknown) => (typeof l === "string" && /^\/(?!\/)/.test(l) ? l : null);

export async function NotificationsPage({
  basePath,
  searchParams,
}: {
  basePath: string;
  searchParams: Promise<{ page?: string }>;
}) {
  const user = await requireRole([
    "CANDIDATE",
    "HR",
    "COMPANY_ADMIN",
    "PLACEMENT_COORDINATOR",
    "PLATFORM_ADMIN",
  ]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  const res = await load(() =>
    listNotifications(getDb(), user.id, { limit: PAGE_SIZE + 1, offset }),
  );
  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <ActionButton
            action="/api/notifications/read-all"
            label="Mark all as read"
            success="All notifications marked as read."
          />
        }
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load notifications">
          {res.error}
        </Alert>
      ) : res.data.length === 0 ? (
        <EmptyState title="No notifications yet" />
      ) : (
        <>
          <ul className="space-y-3">
            {res.data.slice(0, PAGE_SIZE).map((n) => {
              const p = n.payload as { title?: string; body?: string; link?: string };
              const link = safeLink(p.link);
              return (
                <li key={n.id} className="rounded-lg border border-border bg-surface p-4">
                  <p className="font-semibold">
                    {n.read ? null : (
                      <span className="mr-2 rounded-sm bg-info px-2 py-0.5 text-sm text-info-foreground">
                        New
                      </span>
                    )}
                    {p.title ?? n.type}
                  </p>
                  {p.body ? <p>{p.body}</p> : null}
                  <p className="text-sm text-text-muted">{fmtDateTime(n.createdAt)}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    {link ? (
                      <Link href={link}>
                        Open<span className="sr-only">: {p.title ?? n.type}</span>
                      </Link>
                    ) : null}
                    {n.read ? null : (
                      <ActionButton
                        action={`/api/notifications/${n.id}/read`}
                        label="Mark as read"
                        target={`: ${p.title ?? n.type}`}
                        success="Marked as read."
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination basePath={basePath} page={page} hasNext={res.data.length > PAGE_SIZE} />
        </>
      )}
    </>
  );
}
