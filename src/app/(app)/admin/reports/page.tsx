import { ActionButton, ApiForm } from "@/components/roles/forms";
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
import { requireRole } from "@/server/http/current-user";
import { listAdmin } from "@/server/services/fraud";

export const metadata = { title: "Fraud reports" };

export const dynamic = "force-dynamic";

const STATUSES = ["OPEN", "UNDER_INVESTIGATION", "SUBSTANTIATED", "DISMISSED"] as const;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const user = await requireRole(["PLATFORM_ADMIN"]);
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status);
  const { page, offset } = pageParams(sp.page, PAGE_SIZE);
  const res = await load(() => listAdmin(getDb(), { status, limit: PAGE_SIZE + 1, offset }));
  return (
    <>
      <PageHeader
        title="Fraud reports"
        description="Take a report, add notes, decide, and blacklist when substantiated. You cannot decide a report you filed."
      />
      <nav aria-label="Filter by status" className="mb-4 flex flex-wrap gap-3">
        <a href="/admin/reports" aria-current={status ? undefined : "page"}>
          All
        </a>
        {STATUSES.map((s) => (
          <a
            key={s}
            href={`/admin/reports?status=${s}`}
            aria-current={status === s ? "page" : undefined}
          >
            {s.replace(/_/g, " ").toLowerCase()}
          </a>
        ))}
      </nav>
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load reports">
          {res.error}
        </Alert>
      ) : res.data.length === 0 ? (
        <EmptyState title="No reports in this view" />
      ) : (
        <ul className="space-y-4">
          {res.data.slice(0, PAGE_SIZE).map((r) => {
            const mine = r.assignedAdminId === user.id;
            return (
              <li key={r.id}>
                <Card aria-label={`Report ${r.id}`} className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-lg font-bold">
                      {r.subjectType.replace(/_/g, " ").toLowerCase()}: {r.subjectRef}
                    </h2>
                    <StatusBadge status={r.status} />
                  </div>
                  <p>
                    {r.category.replace(/_/g, " ").toLowerCase()} &middot; filed{" "}
                    {fmtDate(r.createdAt)}
                    {mine ? " \u00B7 assigned to you" : ""}
                  </p>
                  <p>{r.description}</p>
                  {r.evidenceDocumentId ? (
                    <a href={`/api/admin/reports/${r.id}/evidence`}>Download evidence</a>
                  ) : null}
                  {r.decisionReason ? <p>Decision: {r.decisionReason}</p> : null}
                  {r.status === "OPEN" ? (
                    <ActionButton
                      action={`/api/admin/reports/${r.id}/assign`}
                      label="Take this report"
                      target={r.subjectRef}
                      variant="primary"
                      success="Report assigned to you."
                    />
                  ) : null}
                  {r.status === "UNDER_INVESTIGATION" && mine ? (
                    <>
                      <details>
                        <summary className="min-h-11 cursor-pointer font-semibold">
                          Add an investigation note
                          <span className="sr-only"> for {r.subjectRef}</span>
                        </summary>
                        <ApiForm
                          idSuffix={`-n-${r.id}`}
                          action={`/api/admin/reports/${r.id}/notes`}
                          submit="Add note"
                          target={`for ${r.subjectRef}`}
                          success="Note added."
                          fields={[
                            {
                              name: "note",
                              label: "Note",
                              kind: "textarea",
                              required: true,
                              maxLength: 5000,
                            },
                          ]}
                        />
                      </details>
                      <details>
                        <summary className="min-h-11 cursor-pointer font-semibold">
                          Decide this report
                          <span className="sr-only"> {r.subjectRef}</span>
                        </summary>
                        <ApiForm
                          idSuffix={`-d-${r.id}`}
                          action={`/api/admin/reports/${r.id}/decide`}
                          submit="Record decision"
                          target={`for ${r.subjectRef}`}
                          success="Decision recorded."
                          fields={[
                            {
                              name: "decision",
                              label: "Decision",
                              kind: "select",
                              required: true,
                              options: [
                                { value: "SUBSTANTIATED", label: "Substantiated" },
                                { value: "DISMISSED", label: "Dismissed" },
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
                      </details>
                    </>
                  ) : null}
                  {r.status === "SUBSTANTIATED" ? (
                    <details>
                      <summary className="min-h-11 cursor-pointer font-semibold">
                        Create a blacklist entry
                        <span className="sr-only"> for {r.subjectRef}</span>
                      </summary>
                      <ApiForm
                        idSuffix={`-b-${r.id}`}
                        action="/api/admin/blacklist"
                        submit="Create blacklist entry"
                        target={`for ${r.subjectRef}`}
                        danger
                        success="Blacklist entry created."
                        extra={{ reportId: r.id }}
                        fields={[
                          ...(r.subjectType === "OFFER"
                            ? [
                                {
                                  name: "target",
                                  label: "Who is blacklisted",
                                  kind: "select" as const,
                                  required: true,
                                  options: [
                                    { value: "ORGANIZATION", label: "The organization" },
                                    { value: "HR_USER", label: "The HR user" },
                                    { value: "CANDIDATE_USER", label: "The candidate" },
                                  ],
                                },
                              ]
                            : []),
                          {
                            name: "reason",
                            label: "Public reason",
                            kind: "textarea",
                            required: true,
                            minLength: 20,
                            maxLength: 2000,
                            hint: "At least 20 characters.",
                          },
                        ]}
                      />
                    </details>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination
        basePath="/admin/reports"
        page={page}
        hasNext={res.data !== undefined && res.data.length > PAGE_SIZE}
        params={status ? { status } : {}}
      />
    </>
  );
}
