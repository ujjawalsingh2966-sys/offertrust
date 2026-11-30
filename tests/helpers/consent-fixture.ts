import { schema } from "../../src/server/db/client";
import { fraudFixture } from "./fraud-fixture";

const { offers, orgMemberships } = schema;
let n = 0;

type F = Awaited<ReturnType<typeof fraudFixture>>;

/** VERIFIED org with an approved HR who issued an offer to the candidate; candidate also holds `others` offers elsewhere. */
export async function consentFixture(f: F, opts: { others?: number } = {}) {
  const org = await f.makeOrg(f.db, { status: "VERIFIED" });
  const hr = f.login(await f.makeUser(f.db, { role: "HR" }));
  await f.db.insert(orgMemberships).values({ orgId: org.id, userId: hr.id, status: "APPROVED" });
  const candidate = f.login(await f.makeUser(f.db, { privacyDiscoverable: true }));
  const offer = (o: Partial<typeof offers.$inferInsert>) =>
    f.db
      .insert(offers)
      .values({
        publicCode: `OT-TEST-${++n}`,
        candidateId: candidate.id,
        candidateEmail: candidate.email,
        roleTitle: "Engineer",
        ctcTotal: 1_500_000,
        ctcFixed: 1_000_000,
        ctcVariable: 500_000,
        verificationStatus: "VERIFIED",
        source: "ISSUED",
        orgId: org.id,
        ...o,
      })
      .returning()
      .then((r) => r[0]);
  await offer({ ctcTotal: 900_000, ctcFixed: 600_000, ctcVariable: 300_000 }); // issued by hr's org
  const others = [];
  for (let i = 0; i < (opts.others ?? 2); i++) {
    const other = await f.makeOrg(f.db, { status: "VERIFIED" });
    // Distinct, greppable amounts: 7_770_000 total, 5_550_000 fixed, 2_220_000 variable.
    others.push(
      await offer({
        orgId: other.id,
        ctcTotal: 7_770_000,
        ctcFixed: 5_550_000,
        ctcVariable: 2_220_000,
      }),
    );
  }
  return { org, hr, candidate, others, offer };
}

export const PURPOSE = "Confirming competing offers to plan our recruitment.";
