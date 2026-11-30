import { Alert, Card, DataTable, PageHeader, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listMine } from "@/server/services/fraud";
import { ApiForm } from "./forms";
import { fmtDate, load } from "./lib";

const SUBJECTS = [
  ["OFFER", "An offer (use its offer code)"],
  ["ORGANIZATION", "An organization (legal name or domain)"],
  ["HR_USER", "An HR person (email)"],
  ["CANDIDATE_USER", "A candidate (email)"],
];
const CATEGORIES = [
  ["FAKE_OFFER", "Fake offer"],
  ["MISLEADING_INFORMATION", "Misleading information"],
  ["IMPERSONATION", "Impersonation"],
  ["PAYMENT_REQUEST", "Asked me to pay money"],
  ["OTHER", "Something else"],
];
const opts = (a: string[][]) => a.map(([value, label]) => ({ value, label }));

export async function ReportPage() {
  const user = await requireRole([
    "CANDIDATE",
    "HR",
    "COMPANY_ADMIN",
    "PLACEMENT_COORDINATOR",
    "PLATFORM_ADMIN",
  ]);
  const mine = await load(() => listMine(getDb(), user.id));
  return (
    <>
      <PageHeader
        title="Report suspected fraud"
        description="A platform administrator investigates every report. Describe what happened and attach proof if you have it."
      />
      <Card className="mb-8 max-w-2xl">
        <ApiForm
          action="/api/reports"
          multipart
          submit="Send report"
          success="Report received. An administrator will review it."
          fields={[
            {
              name: "subjectType",
              label: "What are you reporting?",
              kind: "select",
              required: true,
              options: opts(SUBJECTS),
            },
            {
              name: "subjectRef",
              label: "Reference",
              required: true,
              maxLength: 200,
              hint: "Offer code, organization name, or email address.",
            },
            {
              name: "category",
              label: "Category",
              kind: "select",
              required: true,
              options: opts(CATEGORIES),
            },
            {
              name: "description",
              label: "What happened",
              kind: "textarea",
              required: true,
              minLength: 30,
              maxLength: 5000,
              hint: "At least 30 characters.",
            },
            {
              name: "evidence",
              label: "Evidence (optional)",
              kind: "file",
              accept: "application/pdf,image/png,image/jpeg",
              hint: "PDF, PNG or JPEG, up to 2 MB.",
            },
          ]}
        />
      </Card>
      <h2 className="mb-2 text-xl font-bold">My reports</h2>
      {mine.error !== undefined ? (
        <Alert tone="danger" title="Could not load your reports">
          {mine.error}
        </Alert>
      ) : (
        <DataTable
          caption="My fraud reports"
          empty="You have not filed any reports."
          rows={mine.data}
          rowKey={(r) => r.id}
          columns={[
            { header: "Filed", rowHeader: true, render: (r) => fmtDate(r.createdAt) },
            {
              header: "About",
              render: (r) => `${r.subjectType.toLowerCase().replace("_", " ")}: ${r.subjectRef}`,
            },
            { header: "Category", render: (r) => r.category.replace(/_/g, " ").toLowerCase() },
            { header: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { header: "Decision reason", render: (r) => r.decisionReason ?? "\u2014" },
          ]}
        />
      )}
    </>
  );
}
