import { ActionButton } from "@/components/roles/forms";
import { fmtDate, load } from "@/components/roles/lib";
import { Alert, DataTable, PageHeader, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listMembers } from "@/server/services/organization";

export const metadata = { title: "HR members" };

export const dynamic = "force-dynamic";

export default async function Members() {
  const user = await requireRole(["COMPANY_ADMIN"]);
  const res = await load(() => listMembers(getDb(), user));
  return (
    <>
      <PageHeader
        title="HR members"
        description="Only approved members can issue offers and review uploads for your organization."
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load members">
          {res.error}
        </Alert>
      ) : (
        <DataTable
          caption="HR membership requests"
          empty="Nobody has asked to join yet."
          rows={res.data.slice(0, 50)}
          rowKey={(m) => m.id}
          columns={[
            { header: "Name", rowHeader: true, render: (m) => m.hrName },
            { header: "Email", render: (m) => m.hrEmail },
            { header: "Requested", render: (m) => fmtDate(m.createdAt) },
            { header: "Status", render: (m) => <StatusBadge status={m.status} /> },
            {
              header: "Action",
              render: (m) => (
                <span className="flex flex-wrap gap-2">
                  {m.status !== "APPROVED" ? (
                    <ActionButton
                      action={`/api/org/members/${m.id}/approve`}
                      label="Approve"
                      target={`for ${m.hrName}`}
                      variant="primary"
                      success={`${m.hrName} approved.`}
                    />
                  ) : null}
                  {m.status !== "REVOKED" ? (
                    <ActionButton
                      action={`/api/org/members/${m.id}/revoke`}
                      label="Revoke"
                      target={`for ${m.hrName}`}
                      variant="danger"
                      confirm={`Revoke ${m.hrName}?`}
                      success={`${m.hrName} revoked.`}
                    />
                  ) : null}
                </span>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
