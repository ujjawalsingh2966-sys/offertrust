import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "./card";

export type Column<T> = {
  header: string;
  render: (row: T) => ReactNode;
  /** Renders this column's cells as row headers (`<th scope="row">`). Use for the identifying column. */
  rowHeader?: boolean;
};

/** Real table semantics. Wide tables scroll inside their own container, never the page. */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  empty = "Nothing to show yet.",
}: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: string;
}) {
  if (rows.length === 0) return <EmptyState title={empty} />;
  return (
    <div
      className="overflow-x-auto rounded-lg border border-border bg-surface"
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className="w-full border-collapse text-left">
        <caption className="p-3 text-left font-semibold">{caption}</caption>
        <thead>
          <tr className="border-y border-border">
            {columns.map((c) => (
              <th
                key={c.header}
                scope="col"
                className="px-3 py-2 text-sm font-semibold text-text-muted"
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-border last:border-0">
              {columns.map((c) =>
                c.rowHeader ? (
                  <th key={c.header} scope="row" className="px-3 py-2 font-semibold">
                    {c.render(row)}
                  </th>
                ) : (
                  <td key={c.header} className="px-3 py-2 align-top">
                    {c.render(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Prev/next links driven by a `page` (1-based) search param; keeps other params from `params`. */
export function Pagination({
  basePath,
  page,
  hasNext,
  params = {},
}: {
  basePath: string;
  page: number;
  hasNext: boolean;
  params?: Record<string, string>;
}) {
  const href = (p: number) => `${basePath}?${new URLSearchParams({ ...params, page: String(p) })}`;
  if (page <= 1 && !hasNext) return null;
  return (
    <nav aria-label="Pagination" className="mt-4 flex items-center gap-4">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev">
          Previous page
        </Link>
      ) : null}
      <span aria-current="page">Page {page}</span>
      {hasNext ? (
        <Link href={href(page + 1)} rel="next">
          Next page
        </Link>
      ) : null}
    </nav>
  );
}

/** Parses `?page=` into a 1-based page number and the offset for a given page size. */
export function pageParams(raw: string | string[] | undefined, size: number) {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  const page = Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
  return { page, limit: size, offset: (page - 1) * size };
}
