"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/nav";

/** Primary nav; marks the current page with aria-current. Role home links match exactly so they don't stay lit on sub-pages. */
export function NavLinks({ items, label = "Primary" }: { items: NavItem[]; label?: string }) {
  const path = usePathname();
  const isHome = (href: string) =>
    items.some((i) => i.href !== href && i.href.startsWith(`${href}/`));
  const current = (href: string) => path === href || (!isHome(href) && path.startsWith(`${href}/`));
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-x-1 gap-y-1">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={current(i.href) ? "page" : undefined}
              className="inline-flex min-h-11 items-center rounded-md px-3 font-medium text-text no-underline hover:bg-surface aria-[current=page]:border-b-2 aria-[current=page]:border-primary aria-[current=page]:font-bold"
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
