import { schema, type Db } from "../../src/server/db/client";
import { makeInstitution } from "./test-db";
import { fraudFixture } from "./fraud-fixture";

type Status = "VERIFIED" | "PENDING_VERIFICATION" | "REJECTED" | "EXPIRED";
let n = 0;

export const NAMES = { c: "Zephyrine Secretname", d: "Quillon Hiddenperson" };

/**
 * Alpha "sde": 7 VERIFIED (5 from institution 1, 2 from institution 2) plus one PENDING, REJECTED
 * and EXPIRED at an outlier CTC. Beta "analyst": 2 VERIFIED, below k=5.
 */
export async function dashFixture() {
  const f = await fraudFixture();
  const alpha = await f.makeOrg(f.db, { status: "VERIFIED", legalName: "Alpha Corp" });
  const beta = await f.makeOrg(f.db, { status: "VERIFIED", legalName: "Beta Labs" });
  const inst1 = await makeInstitution(f.db);
  const inst2 = await makeInstitution(f.db);
  const emails: string[] = [];
  const mk = async (institutionId: string, fullName: string) => {
    const u = f.login(await f.makeUser(f.db, { institutionId, fullName }));
    emails.push(u.email);
    return u;
  };
  const offer = async (
    db: Db,
    o: {
      org: { id: string } | null;
      cand: { id: string; email: string };
      role: string;
      status: Status;
      ctc: number;
      lifecycle?: "OFFERED" | "ACCEPTED";
      source?: "ISSUED" | "UPLOADED";
    },
  ) => {
    const [row] = await db
      .insert(schema.offers)
      .values({
        publicCode: `DASH-${++n}`,
        orgId: o.org?.id ?? null,
        candidateId: o.cand.id,
        candidateEmail: o.cand.email,
        roleTitle: o.role,
        normalizedRole: o.role,
        ctcTotal: o.ctc,
        ctcFixed: Math.round(o.ctc * 0.8),
        ctcVariable: o.ctc - Math.round(o.ctc * 0.8),
        lifecycleStatus: o.lifecycle ?? "OFFERED",
        verificationStatus: o.status,
        source: o.source ?? "ISSUED",
      })
      .returning();
    return row!;
  };
  const c = [];
  for (let i = 0; i < 5; i++) c.push(await mk(inst1.id, `${NAMES.c} ${i}`));
  const d = [await mk(inst2.id, `${NAMES.d} 0`), await mk(inst2.id, `${NAMES.d} 1`)];
  const alphaOffers = [];
  for (const [i, u] of [...c, ...d].entries()) {
    alphaOffers.push(
      await offer(f.db, {
        org: alpha,
        cand: u,
        role: "sde",
        status: "VERIFIED",
        ctc: 800_000 + i * 100_000,
        lifecycle: i === 0 || i === 4 ? "ACCEPTED" : "OFFERED",
      }),
    );
  }
  await offer(f.db, {
    org: beta,
    cand: c[0]!,
    role: "analyst",
    status: "VERIFIED",
    ctc: 1_234_567,
  });
  await offer(f.db, {
    org: beta,
    cand: d[0]!,
    role: "analyst",
    status: "VERIFIED",
    ctc: 1_111_111,
  });
  for (const [u, status] of [
    [c[1]!, "PENDING_VERIFICATION"],
    [c[2]!, "REJECTED"],
    [c[3]!, "EXPIRED"],
  ] as const) {
    await offer(f.db, { org: alpha, cand: u, role: "sde", status, ctc: 9_999_999 });
  }
  return { ...f, alpha, beta, inst1, inst2, c, d, emails, offer, alphaOffers };
}
