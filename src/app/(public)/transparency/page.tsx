import type { Metadata } from "next";
import { Card, DataTable, PageHeader } from "@/components/ui";
import { dbReady, getDb } from "@/server/db/client";
import { env } from "@/server/env";
import { getTransparency } from "@/server/services/transparency";

export const metadata: Metadata = { title: "Transparency" };
export const dynamic = "force-dynamic";

const BANDS = [
  ["below5L", "Below ₹5 lakh"],
  ["5to10L", "₹5–10 lakh"],
  ["10to20L", "₹10–20 lakh"],
  ["20LPlus", "₹20 lakh and above"],
] as const;

const lakh = (n: number) => `₹${(n / 100_000).toFixed(1)} lakh`;

export default async function TransparencyPage() {
  await dbReady();
  const t = await getTransparency(getDb(), env.K_THRESHOLD);
  const stats = t.byCompanyRole.flatMap((g) =>
    g.stats === "NOT_ENOUGH_DATA" ? [] : [{ g, s: g.stats }],
  );
  return (
    <>
      <PageHeader
        title="Transparency"
        description={`Aggregate figures from verified offers, using one latest verified offer per candidate. A company and role with fewer than ${env.K_THRESHOLD} distinct registered candidates shows "Not enough data" so no one's pay can be inferred.`}
      />
      <Card aria-labelledby="totals" className="mb-8">
        <h2 id="totals" className="text-xl font-bold">
          Platform totals
        </h2>
        <dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="text-text-muted">Verified offers</dt>
          <dd className="font-semibold">{t.totals.verifiedOffers}</dd>
          <dt className="text-text-muted">Verified organizations</dt>
          <dd className="font-semibold">{t.totals.organizations}</dd>
          <dt className="text-text-muted">Blacklisted organizations</dt>
          <dd className="font-semibold">{t.totals.blacklistedOrgs}</dd>
          <dt className="text-text-muted">Open fraud reports</dt>
          <dd className="font-semibold">{t.totals.openReports}</dd>
        </dl>
      </Card>

      <h2 className="mb-3 text-xl font-bold">Median pay by company and role</h2>
      <DataTable
        caption="Verified offers grouped by company and role"
        empty="No verified offers yet."
        rows={t.byCompanyRole}
        rowKey={(g) => `${g.company}|${g.role}`}
        columns={[
          { header: "Company", rowHeader: true, render: (g) => g.company },
          { header: "Role", render: (g) => g.role },
          { header: "Verified offers", render: (g) => g.verifiedOffers },
          {
            header: "Median CTC",
            render: (g) =>
              g.stats === "NOT_ENOUGH_DATA" ? "Not enough data" : lakh(g.stats.median),
          },
        ]}
      />

      {stats.length ? (
        <>
          <h2 className="mb-3 mt-10 text-xl font-bold">Offers by pay band</h2>
          <div
            className="overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Offers by pay band"
          >
            <table className="w-full border-collapse text-left">
              <caption className="p-3 text-left font-semibold">
                Share of distinct candidates&apos; latest verified offers in each CTC band, with
                counts
              </caption>
              <thead>
                <tr className="border-y border-border">
                  <th scope="col" className="px-3 py-2 text-sm text-text-muted">
                    Company and role
                  </th>
                  {BANDS.map(([, label]) => (
                    <th key={label} scope="col" className="px-3 py-2 text-sm text-text-muted">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stats.map(({ g, s }) => {
                  const bandTotal = BANDS.reduce((sum, [key]) => sum + s.bands[key], 0);
                  return (
                    <tr key={`${g.company}|${g.role}`} className="border-b border-border">
                      <th scope="row" className="px-3 py-2 font-semibold">
                        {g.company}, {g.role}
                      </th>
                      {BANDS.map(([k]) => (
                        <td key={k} className="px-3 py-2">
                          <span
                            className="block h-2 rounded-sm bg-primary"
                            style={{
                              width: `${bandTotal === 0 ? 0 : (s.bands[k] / bandTotal) * 100}%`,
                            }}
                            aria-hidden="true"
                          />
                          {s.bands[k]} of {bandTotal}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      <Card className="mt-10">
        <h2 className="text-xl font-bold">Audit log integrity</h2>
        <p className="mt-1 text-text-muted">
          Every action is chained to the one before it. The latest hash:
        </p>
        <p className="mt-2 break-all font-mono text-sm">
          {t.auditHeadHash ?? "No audit events yet."}
        </p>
      </Card>
    </>
  );
}
