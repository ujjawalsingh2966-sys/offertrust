import { load } from "@/components/roles/lib";
import { Alert, Card, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/server/db/client";
import { requireRole } from "@/server/http/current-user";
import { listOffers } from "@/server/services/offers";
import { listHrQueue } from "@/server/services/verification";

export const metadata = { title: "HR workspace" };

export const dynamic = "force-dynamic";

export default async function HrHome() {
  const user = await requireRole(["HR"]);
  const res = await load(async () => {
    const db = getDb();
    const [queue, offers] = await Promise.all([
      listHrQueue(db, user, { limit: 50 }),
      listOffers(db, user, { limit: 50, offset: 0 }),
    ]);
    return {
      queue: queue.length,
      offers: offers.length,
      open: offers.filter((o) => o.lifecycleStatus === "OFFERED").length,
    };
  });
  return (
    <>
      <PageHeader
        title="HR workspace"
        description="What needs your attention."
        actions={<LinkButton href="/hr/issue">Issue an offer</LinkButton>}
      />
      {res.error !== undefined ? (
        <Alert tone="warning" title="Your HR membership is not active">
          {res.error}. Your company administrator must approve you before you can issue or review
          offers.
        </Alert>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-3">
          <li>
            <Card aria-label="Uploads to review">
              <p className="text-3xl font-bold">
                {res.data.queue}
                {res.data.queue === 50 ? "+" : ""}
              </p>
              <p>Uploads waiting for review</p>
              <a href="/hr/review">Open review queue</a>
            </Card>
          </li>
          <li>
            <Card aria-label="Offers awaiting an answer">
              <p className="text-3xl font-bold">{res.data.open}</p>
              <p>Offers awaiting a candidate answer (latest 50)</p>
              <a href="/hr/offers">Open offer register</a>
            </Card>
          </li>
          <li>
            <Card aria-label="Candidate check">
              <p className="text-lg font-bold">Candidate check</p>
              <p>See how many other verified offers a candidate holds, or ask for consent.</p>
              <a href="/hr/check">Check a candidate</a>
            </Card>
          </li>
        </ul>
      )}
    </>
  );
}
