import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { users } from "../db/schema/identity";
import { AppError } from "../http/errors";
import { appendAudit } from "./audit";
import type { SessionUser } from "./session";

export const profileUpdateSchema = z
  .strictObject({
    fullName: z.string().trim().min(1).max(200).optional(),
    academicProgram: z.string().trim().max(200).nullable().optional(),
    graduationYear: z.number().int().min(1950).max(2100).nullable().optional(),
    privacyDiscoverable: z.boolean().optional(),
  })
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Choose a field to update",
  );

const columns = {
  id: users.id,
  role: users.role,
  fullName: users.fullName,
  email: users.email,
  institutionId: users.institutionId,
  academicProgram: users.academicProgram,
  graduationYear: users.graduationYear,
  privacyDiscoverable: users.privacyDiscoverable,
};

export async function getProfile(db: Db, actor: SessionUser) {
  const [profile] = await db.select(columns).from(users).where(eq(users.id, actor.id));
  if (!profile) throw new AppError("NOT_FOUND", "Profile not found");
  return profile;
}
export type Profile = Awaited<ReturnType<typeof getProfile>>;

/** Identity and role are immutable here; the authenticated session supplies the target user. */
export async function updateProfile(
  db: Db,
  actor: SessionUser,
  input: z.infer<typeof profileUpdateSchema>,
) {
  if (
    actor.role !== "CANDIDATE" &&
    [input.academicProgram, input.graduationYear, input.privacyDiscoverable].some(
      (value) => value !== undefined,
    )
  ) {
    throw new AppError("FORBIDDEN", "Candidate settings are only available to candidates");
  }
  return db.transaction(async (tx) => {
    const [profile] = await tx
      .update(users)
      .set(input)
      .where(eq(users.id, actor.id))
      .returning(columns);
    if (!profile) throw new AppError("NOT_FOUND", "Profile not found");
    await appendAudit(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "PROFILE_UPDATED",
      targetType: "user",
      targetId: actor.id,
      metadata: {
        fields: Object.keys(input).filter((key) => input[key as keyof typeof input] !== undefined),
      },
    });
    return profile;
  });
}
