import { and, eq, inArray } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { blacklistEntries } from "../db/schema/fraud";
import { AppError } from "../http/errors";

export type BlacklistSubject = { type: "ORG" | "USER"; id: string };

/** True while an ACTIVE or UNDER_APPEAL entry exists: the entry stays enforced during an appeal (Req 33). */
export async function isBlacklisted(txOrDb: Tx | Db, subject: BlacklistSubject): Promise<boolean> {
  const types =
    subject.type === "ORG" ? (["ORGANIZATION"] as const) : (["HR_USER", "CANDIDATE_USER"] as const);
  const rows = await txOrDb
    .select({ id: blacklistEntries.id })
    .from(blacklistEntries)
    .where(
      and(
        eq(blacklistEntries.subjectId, subject.id),
        inArray(blacklistEntries.subjectType, [...types]),
        inArray(blacklistEntries.status, ["ACTIVE", "UNDER_APPEAL"]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function assertNotBlacklisted(
  txOrDb: Tx | Db,
  subject: BlacklistSubject,
): Promise<void> {
  if (await isBlacklisted(txOrDb, subject)) {
    throw new AppError(
      "FORBIDDEN",
      subject.type === "ORG"
        ? "This organization is blacklisted and cannot perform this action"
        : "This account is blacklisted and cannot perform this action",
    );
  }
}
