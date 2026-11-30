import { ApiForm } from "@/components/roles/forms";
import { load } from "@/components/roles/lib";
import { Alert, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listMyAppeals } from "@/server/services/blacklist";

export const metadata = { title: "My blacklist entries and appeals" };

export const dynamic = "force-dynamic";

export default async function AppealsPage() {
  const user = await requireRole(["CANDIDATE"]);
  const res = await load(() => listMyAppeals(getDb(), user.id));
  return (
    <>
      <PageHeader
        title="My blacklist entries and appeals"
        description="If you are listed after a fraud report you can appeal once. The listing stays in force while the appeal is decided."
      />
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load your entries">
          {res.error}
        </Alert>
      ) : res.data.length === 0 ? (
        <EmptyState title="No blacklist entries concern you" />
      ) : (
        <ul className="space-y-4">
          {res.data.map((e) => (
            <li key={e.entryId}>
              <Card aria-label={`Entry ${e.entryId}`} className="space-y-2">
                <StatusBadge status={e.entryStatus} explain />
                <p>Reason given: {e.reason}</p>
                {e.appealId ? (
                  <>
                    <p className="font-semibold">
                      Appeal: <StatusBadge status={e.appealStatus ?? "OPEN"} />
                    </p>
                    {e.resolutionReason ? <p>Decision reason: {e.resolutionReason}</p> : null}
                  </>
                ) : (
                  <ApiForm
                    action="/api/appeals"
                    submit="File appeal"
                    target={`for entry ${e.entryId}`}
                    success="Appeal filed. A different administrator will review it."
                    extra={{ blacklistEntryId: e.entryId }}
                    fields={[
                      {
                        name: "explanation",
                        label: "Why this entry is wrong",
                        kind: "textarea",
                        required: true,
                        minLength: 50,
                        maxLength: 5000,
                        hint: "At least 50 characters.",
                      },
                    ]}
                  />
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
