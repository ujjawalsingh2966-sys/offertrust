import Link from "next/link";
import type { ReactNode } from "react";
import { PUBLIC_NAV, ROLE_HOME, ROLE_NAV } from "@/lib/nav";
import { getDb } from "@/server/db/client";
import { unreadCount } from "@/server/services/notification";
import type { SessionUser } from "@/server/services/session";
import { LogoutButton } from "./logout-button";
import { NavLinks } from "./nav-links";

function Frame({
  nav,
  actions,
  children,
}: {
  nav: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2">
          <Link href="/" className="text-xl font-bold tracking-tight text-text no-underline">
            OfferTrust
          </Link>
          {nav}
          {actions ? <div className="flex items-center gap-3">{actions}</div> : null}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8">
        {children}
      </main>
      <footer className="border-t border-border">
        <p className="mx-auto max-w-6xl px-4 py-6 text-sm text-text-muted">
          OfferTrust checks offer letters against issuer records. It never sells or shares
          compensation without consent.
        </p>
      </footer>
    </>
  );
}

/** Header for visitors, or a link back to the workspace for signed-in users on public pages. */
export function PublicShell({ user, children }: { user: SessionUser | null; children: ReactNode }) {
  const items = user
    ? [
        ...PUBLIC_NAV.filter((i) => i.href !== "/login" && i.href !== "/register"),
        { href: ROLE_HOME[user.role], label: "My workspace" },
      ]
    : PUBLIC_NAV;
  return <Frame nav={<NavLinks items={items} />}>{children}</Frame>;
}

/** Header with role-aware nav, notification bell (server-fetched unread count) and logout. */
export async function AppShell({ user, children }: { user: SessionUser; children: ReactNode }) {
  const unread = await unreadCount(getDb(), user.id).catch(() => 0);
  return (
    <Frame
      nav={
        <NavLinks
          items={[...ROLE_NAV[user.role], { href: "/settings", label: "Profile & privacy" }]}
        />
      }
      actions={
        <>
          <Link
            href="/notifications"
            className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-medium text-text no-underline hover:bg-bg"
          >
            Notifications
            <span
              className="rounded-sm bg-info px-1.5 text-sm font-bold text-info-foreground"
              aria-label={`${unread} unread`}
            >
              {unread}
            </span>
          </Link>
          <span className="text-sm text-text-muted">
            <span className="sr-only">Signed in as </span>
            {user.fullName}
          </span>
          <LogoutButton />
        </>
      }
    >
      {children}
    </Frame>
  );
}
