import { ApiForm } from "@/components/roles/forms";
import { PAGE_SIZE, fmtDate, load } from "@/components/roles/lib";
import {
  Alert,
  Card,
  EmptyState,
  PageHeader,
  Pagination,
  StatusBadge,
  pageParams,
} from "@/components/ui";
import { getDb } from "@/server/db/client";
import { appeals, blacklistEntries } from "@/server/db/schema/fraud";
import { users } from "@/server/db/schema/identity";
import { requireRole } from "@/server/http/current-user";
import { desc, eq } from "drizzle-orm";

export const metadata = { title: "Admin appeals" };

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireRole(["PLATFORM_ADMIN"]);
  const { page, offset } = pageParams((await searchParams).page, PAGE_SIZE);
  const res = await load(() =>
    getDb()
      .select({
        id: appeals.id,
        status: appeals.status,
        explanation: appeals.explanation,
        createdAt: appeals.createdAt,
        resolutionReason: appeals.resolutionReason,
        entryReason: blacklistEntries.reason,
        entryStatus: blacklistEntries.status,
        entryCreatedBy: blacklistEntries.createdBy,
        decidedByName: users.fullName,
      })
      .from(appeals)
      .innerJoin(blacklistEntries, eq(blacklistEntries.id, appeals.blacklistEntryId))
      .innerJoin(users, eq(users.id, blacklistEntries.createdBy))
      .orderBy(desc(appeals.createdAt), desc(appeals.id))
      .limit(PAGE_SIZE + 1)
      .offset(offset),
  );
  return (
    <>
      <PageHeader
        title="Appeals"
        description="A different administrator from the one who created the blacklist entry must resolve each appeal."
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load appeals">
          {res.error}
        </Alert>
      ) : res.data.length === 0 ? (
        <EmptyState title="No appeals yet" />
      ) : (
        <>
          <ul className="space-y-4">
            {res.data.slice(0, PAGE_SIZE).map((a) => (
              <li key={a.id}>
                <Card aria-label={`Appeal ${a.id}`} className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusBadge status={a.status} />
                    <StatusBadge status={a.entryStatus} />
                    <span className="text-sm text-text-muted">Filed {fmtDate(a.createdAt)}</span>
                  </div>
                  <p>
                    <strong>Blacklist reason:</strong> {a.entryReason}
                  </p>
                  <p>
                    <strong>Entry created by:</strong>{" "}
                    {a.entryCreatedBy === user.id ? "you" : a.decidedByName}
                  </p>
                  <p>
                    <strong>Appeal:</strong> {a.explanation}
                  </p>
                  {a.resolutionReason ? (
                    <p>
                      <strong>Resolution:</strong> {a.resolutionReason}
                    </p>
                  ) : null}
                  {a.status === "OPEN" ? (
                    a.entryCreatedBy === user.id ? (
                      <Alert tone="warning" title="You created this entry">
                        Another administrator must resolve this appeal.
                      </Alert>
                    ) : (
                      <ApiForm
                        idSuffix={`-${a.id}`}
                        action={`/api/admin/appeals/${a.id}/resolve`}
                        submit="Resolve appeal"
                        target={`for appeal ${a.id.slice(0, 8)}`}
                        success="Appeal resolved."
                        fields={[
                          {
                            name: "outcome",
                            label: "Outcome",
                            kind: "select",
                            required: true,
                            options: [
                              { value: "UPHELD", label: "Upheld (entry stays)" },
                              { value: "OVERTURNED", label: "Overturned (entry removed)" },
                            ],
                          },
                          {
                            name: "reason",
                            label: "Reason",
                            kind: "textarea",
                            required: true,
                            minLength: 20,
                            maxLength: 2000,
                            hint: "At least 20 characters.",
                          },
                        ]}
                      />
                    )
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
          <Pagination basePath="/admin/appeals" page={page} hasNext={res.data.length > PAGE_SIZE} />
        </>
      )}
    </>
  );
}
