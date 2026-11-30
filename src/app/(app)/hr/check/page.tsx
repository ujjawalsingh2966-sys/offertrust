import { ApiForm } from "@/components/roles/forms";
import { load } from "@/components/roles/lib";
import { Alert, Button, Card, Field, PageHeader } from "@/components/ui";
import { SHAREABLE_FIELDS } from "@/server/domain/consent";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { checkOtherOffers } from "@/server/services/consent";

export const metadata = { title: "Candidate check" };

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  company: "Company",
  role: "Role",
  ctc: "Total CTC",
  fixed: "Fixed pay",
  variable: "Variable pay",
  lifecycle_status: "Offer status",
  verification_status: "Verification status",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const user = await requireRole(["HR"]);
  const email = ((await searchParams).email ?? "").trim().slice(0, 254);
  const res = email ? await load(() => checkOtherOffers(getDb(), user, email)) : null;
  return (
    <>
      <PageHeader
        title="Candidate check"
        description="For a candidate you already issued an offer to: count their other verified, open offers. No details are shown."
      />
      <form method="get" className="mb-6 max-w-xl">
        <Field label="Candidate email" name="email" type="email" required defaultValue={email} />
        <Button type="submit">Check</Button>
      </form>
      {res ? (
        <div role="status" aria-live="polite">
          {res.error !== undefined ? (
            <Alert tone="danger" title="Check failed">
              {res.error}
            </Alert>
          ) : !res.data.candidateKnown ? (
            <Alert tone="info" title="No result available">
              This candidate is unknown to your organization or has not made this information
              available.
            </Alert>
          ) : (
            <Alert
              tone="success"
              title={`${res.data.verifiedOtherOffers} other verified open offer(s)`}
            >
              Counted across other organizations. Details need the candidate&apos;s consent.
            </Alert>
          )}
        </div>
      ) : null}
      <Card className="mt-6 max-w-2xl" aria-labelledby="req-h">
        <h2 id="req-h" className="mb-3 text-xl font-bold">
          Request consent for details
        </h2>
        <ApiForm
          action="/api/consent/requests"
          submit="Send request"
          success="Request sent. The candidate has been notified."
          fields={[
            {
              name: "candidateEmail",
              label: "Candidate email",
              kind: "email",
              required: true,
              defaultValue: email,
            },
            {
              name: "purpose",
              label: "Purpose",
              kind: "textarea",
              required: true,
              minLength: 20,
              maxLength: 500,
              hint: "Tell the candidate why you need this (at least 20 characters).",
            },
            {
              name: "expiresInDays",
              label: "Access lasts (days, 1 to 14)",
              kind: "number",
              required: true,
              min: 1,
              max: 14,
              defaultValue: "7",
            },
          ]}
          checks={[
            {
              name: "fields",
              legend: "Fields you are asking to see",
              required: true,
              options: SHAREABLE_FIELDS.map((f) => ({ value: f, label: LABEL[f] ?? f })),
            },
          ]}
        />
      </Card>
    </>
  );
}
