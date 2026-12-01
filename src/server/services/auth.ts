import { randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { institutions, users } from "../db/schema/identity";
import { offers } from "../db/schema/offers";
import { orgMemberships, organizations } from "../db/schema/organizations";
import { FREE_EMAIL_DOMAINS } from "../domain/risk-patterns";
import { AppError } from "../http/errors";
import {
  createVerificationCustomToken,
  isFirebaseConfigured,
  isFirebaseEmailVerified,
  verifyFirebaseEmailToken,
  verifyRecoveryIdentity,
} from "../integrations/firebase-admin";
import {
  PASSWORD_MAX,
  PASSWORD_MIN,
  hashPassword,
  validatePasswordPolicy,
  verifyDummy,
  verifyPassword,
} from "../security/password";
import { appendAudit } from "./audit";
import { notify } from "./notification";
import { isRateLimited, rateLimit } from "./rate-limiter";
import { createSession, type SessionUser } from "./session";

export const GENERIC_LOGIN_ERROR = "Invalid email or password";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const fullName = z.string().trim().min(1).max(200);
const password = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);
const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?=.{3,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, "Invalid domain");
const common = { fullName, email, password };

// The discriminator is the only source of the role; PLATFORM_ADMIN / PLACEMENT_COORDINATOR cannot match it (3.1, 3.2).
export const registerSchema = z.discriminatedUnion("role", [
  z.strictObject({
    role: z.literal("CANDIDATE"),
    ...common,
    institutionId: z.uuid(),
    academicProgram: z.string().trim().max(200).optional(),
    graduationYear: z.number().int().min(1950).max(2100).optional(),
  }),
  z.strictObject({
    role: z.literal("COMPANY_ADMIN"),
    ...common,
    legalName: z.string().trim().min(1).max(300),
    emailDomain: domain,
    website: z.url().max(500).optional(),
  }),
  z.strictObject({ role: z.literal("HR"), ...common, orgId: z.uuid() }),
]);
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1).max(PASSWORD_MAX),
});

const fieldError = (field: string, message: string) =>
  new AppError("VALIDATION_ERROR", "Invalid request", { fields: { [field]: message } });

const domainOf = (addr: string) => addr.slice(addr.lastIndexOf("@") + 1);

function isUniqueViolation(e: unknown): boolean {
  const code = (e as { cause?: { code?: string }; code?: string })?.cause?.code;
  return code === "23505" || (e as { code?: string })?.code === "23505";
}

/** Creates the account for the chosen form; every write and audit event share one transaction. */
export async function register(
  db: Db,
  input: RegisterInput,
): Promise<{ userId: string; firebaseCustomToken?: string }> {
  if (process.env.NODE_ENV === "production" && !isFirebaseConfigured())
    throw new AppError("FORBIDDEN", "Email verification is temporarily unavailable");
  const policyError = validatePasswordPolicy(input.password);
  if (policyError) throw fieldError("password", policyError);
  const passwordHash = await hashPassword(input.password);
  try {
    const result = await db.transaction(async (tx) => {
      const base = { fullName: input.fullName, email: input.email, passwordHash };
      let userId: string;
      if (input.role === "CANDIDATE") {
        const [inst] = await tx
          .select({ id: institutions.id })
          .from(institutions)
          .where(eq(institutions.id, input.institutionId));
        if (!inst) throw fieldError("institutionId", "Institution does not exist");
        [{ id: userId }] = await tx
          .insert(users)
          .values({
            ...base,
            role: "CANDIDATE",
            institutionId: inst.id,
            academicProgram: input.academicProgram,
            graduationYear: input.graduationYear,
          })
          .returning({ id: users.id });
      } else if (input.role === "COMPANY_ADMIN") {
        if (domainOf(input.email) !== input.emailDomain) {
          throw fieldError("emailDomain", "Email domain must match the organization domain");
        }
        if (FREE_EMAIL_DOMAINS.includes(input.emailDomain)) {
          throw fieldError("emailDomain", "Free email domains cannot be used for an organization");
        }
        [{ id: userId }] = await tx
          .insert(users)
          .values({ ...base, role: "COMPANY_ADMIN" })
          .returning({ id: users.id });
        const [org] = await tx
          .insert(organizations)
          .values({
            legalName: input.legalName,
            emailDomain: input.emailDomain,
            website: input.website,
            dnsToken: randomBytes(16).toString("hex"),
            adminUserId: userId,
          })
          .returning({ id: organizations.id });
        await appendAudit(tx, {
          actorId: userId,
          actorRole: "COMPANY_ADMIN",
          action: "ORG_APPLIED",
          targetType: "organization",
          targetId: org.id,
        });
        const admins = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, "PLATFORM_ADMIN"));
        for (const a of admins) {
          await notify(tx, {
            userId: a.id,
            type: "ORG_APPLICATION",
            title: "New organization application",
            body: input.legalName,
            link: "/admin",
          });
        }
      } else {
        const [org] = await tx
          .select()
          .from(organizations)
          .where(eq(organizations.id, input.orgId));
        if (!org || org.status !== "VERIFIED") {
          throw fieldError("orgId", "Organization is not a verified organization");
        }
        if (domainOf(input.email) !== org.emailDomain) {
          throw fieldError("email", "Email domain must match the organization domain");
        }
        [{ id: userId }] = await tx
          .insert(users)
          .values({ ...base, role: "HR" })
          .returning({ id: users.id });
        await tx.insert(orgMemberships).values({ orgId: org.id, userId });
        if (org.adminUserId) {
          await notify(tx, {
            userId: org.adminUserId,
            type: "HR_MEMBERSHIP_REQUEST",
            title: "New HR membership request",
            body: input.fullName,
            link: "/company",
          });
        }
      }
      await appendAudit(tx, {
        actorId: userId,
        actorRole: input.role,
        action: "USER_REGISTERED",
        targetType: "user",
        targetId: userId,
      });
      return { userId };
    });
    if (isFirebaseConfigured()) {
      const firebaseCustomToken = await createVerificationCustomToken(
        input.email,
        result.userId,
      ).catch((err) => {
        console.warn("[firebase] verification setup failed", {
          name: err instanceof Error ? err.name : "Error",
          message: err instanceof Error ? err.message : String(err),
          code: (err as { code?: string })?.code ?? null,
        });
        return null;
      });
      if (firebaseCustomToken) return { ...result, firebaseCustomToken };
    }
    return result;
  } catch (e) {
    if (isUniqueViolation(e))
      throw new AppError("CONFLICT", "Email or organization already registered");
    throw e;
  }
}

/** Failures are counted per email, successes never are. Every failure path returns the same error. */
export async function login(
  db: Db,
  input: z.infer<typeof loginSchema>,
  now = new Date(),
): Promise<{ token: string; expiresAt: Date; user: SessionUser }> {
  const failKey = `loginEmailFailures:email:${input.email}`;
  const lock = await isRateLimited(db, failKey, "loginEmailFailures", now);
  if (lock.limited) {
    throw new AppError("RATE_LIMITED", "Too many requests", {
      retryAfterSeconds: lock.retryAfterSeconds,
    });
  }
  const [row] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${input.email}`);
  const ok = row
    ? await verifyPassword(row.passwordHash, input.password)
    : await verifyDummy(input.password);
  if (!row || !ok || row.status !== "ACTIVE") {
    await rateLimit(db, failKey, "loginEmailFailures", now);
    await appendAudit(db, {
      actorId: row?.id ?? null,
      actorRole: row?.role ?? null,
      action: "LOGIN_FAILED",
      targetType: "user",
      targetId: row?.id ?? null,
    });
    throw new AppError("UNAUTHENTICATED", GENERIC_LOGIN_ERROR);
  }
  if (process.env.NODE_ENV === "production" && !row.emailVerified && !isFirebaseConfigured())
    throw new AppError("FORBIDDEN", "Email verification is temporarily unavailable");
  if (isFirebaseConfigured() && !row.emailVerified) {
    const verifiedInFirebase = await isFirebaseEmailVerified(
      row.email,
      row.id,
      row.firebaseUid,
    ).catch(() => false);
    if (!verifiedInFirebase) {
      throw new AppError("FORBIDDEN", "Please verify your email before signing in");
    }
    await db.update(users).set({ emailVerified: true }).where(eq(users.id, row.id));
    row.emailVerified = true;
  }
  if (row.emailVerified) {
    await db
      .update(offers)
      .set({ candidateId: row.id })
      .where(and(sql`lower(${offers.candidateEmail}) = ${row.email}`, isNull(offers.candidateId)));
  }
  const session = await createSession(db, row.id, now);
  await appendAudit(db, {
    actorId: row.id,
    actorRole: row.role,
    action: "LOGIN_SUCCEEDED",
    targetType: "user",
    targetId: row.id,
  });
  return {
    ...session,
    user: {
      id: row.id,
      role: row.role,
      fullName: row.fullName,
      email: row.email,
      institutionId: row.institutionId,
      status: row.status,
    },
  };
}

export const verifyEmailSchema = z.strictObject({
  idToken: z.string().min(1).max(4096),
});

/** Marks a user's email as verified after Firebase verifies their email token. */
export async function verifyEmailWithToken(db: Db, idToken: string): Promise<{ verified: true }> {
  if (!isFirebaseConfigured()) {
    throw new AppError("VALIDATION_ERROR", "Email verification is not configured");
  }
  const identity = await verifyFirebaseEmailToken(idToken);
  if (!identity) {
    throw new AppError("VALIDATION_ERROR", "Invalid or unverified email token");
  }
  const verified = await db
    .update(users)
    .set({ emailVerified: true })
    .where(
      and(
        sql`lower(${users.email}) = ${identity.email}`,
        sql`coalesce(${users.firebaseUid}, ${users.id}::text) = ${identity.uid}`,
        eq(users.status, "ACTIVE"),
      ),
    )
    .returning({ id: users.id });
  if (!verified.length)
    throw new AppError("VALIDATION_ERROR", "Identity binding requires recovery");
  return { verified: true };
}

export const listInstitutions = (db: Db) =>
  db
    .select({ id: institutions.id, name: institutions.name })
    .from(institutions)
    .orderBy(institutions.name);

/** The only code path that creates PLATFORM_ADMIN accounts (Req 3.3). Idempotent; returns the emails created. */
export async function bootstrapAdmins(
  db: Db,
  emails: string[],
  plainPassword: string,
): Promise<string[]> {
  const policyError = validatePasswordPolicy(plainPassword);
  if (policyError) throw new Error(policyError);
  const created: string[] = [];
  const passwordHash = await hashPassword(plainPassword);
  for (const raw of emails) {
    const addr = email.parse(raw);
    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(users)
        .values({ role: "PLATFORM_ADMIN", fullName: "Platform Admin", email: addr, passwordHash })
        .onConflictDoNothing()
        .returning({ id: users.id });
      if (!inserted[0]) return;
      created.push(addr);
      await appendAudit(tx, {
        actorId: null,
        actorRole: null,
        action: "ADMIN_BOOTSTRAPPED",
        targetType: "user",
        targetId: inserted[0].id,
      });
    });
  }
  return created;
}

/** Credential-bound resend: never grants a session or accepts an arbitrary existing email. */
export async function resendVerification(db: Db, input: z.infer<typeof loginSchema>) {
  const budget = await rateLimit(
    db,
    `verificationResend:email:${input.email}`,
    "verificationResend",
  );
  if (!budget.allow)
    throw new AppError("RATE_LIMITED", "Too many verification requests", {
      retryAfterSeconds: budget.retryAfterSeconds,
    });
  const [row] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${input.email}`);
  const valid = row
    ? await verifyPassword(row.passwordHash, input.password)
    : await verifyDummy(input.password);
  if (!row || !valid || row.status !== "ACTIVE")
    throw new AppError("UNAUTHENTICATED", GENERIC_LOGIN_ERROR);
  if (!isFirebaseConfigured())
    throw new AppError("FORBIDDEN", "Email verification is temporarily unavailable");
  const firebaseCustomToken = await createVerificationCustomToken(
    row.email,
    row.id,
    row.firebaseUid,
  ).catch(() => null);
  if (!firebaseCustomToken)
    throw new AppError(
      "FORBIDDEN",
      "Verification recovery is unavailable. Contact support; your account is preserved.",
    );
  return { firebaseCustomToken };
}

export const recoverIdentitySchema = loginSchema.extend({ idToken: z.string().min(1).max(8192) });
export async function recoverIdentity(db: Db, input: z.infer<typeof recoverIdentitySchema>) {
  const budget = await rateLimit(
    db,
    `verificationResend:email:${input.email}`,
    "verificationResend",
  );
  if (!budget.allow)
    throw new AppError("RATE_LIMITED", "Too many verification requests", {
      retryAfterSeconds: budget.retryAfterSeconds,
    });
  const [row] = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${input.email}`);
  const valid = row
    ? await verifyPassword(row.passwordHash, input.password)
    : await verifyDummy(input.password);
  if (!row || !valid || row.status !== "ACTIVE")
    throw new AppError("UNAUTHENTICATED", GENERIC_LOGIN_ERROR);
  const uid = await verifyRecoveryIdentity(input.idToken, row.email);
  if (!uid || (row.firebaseUid && row.firebaseUid !== uid))
    throw new AppError("FORBIDDEN", "Independent recent mailbox ownership proof required");
  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(users).where(eq(users.id, row.id)).for("update");
    if (
      !locked ||
      locked.status !== "ACTIVE" ||
      locked.passwordHash !== row.passwordHash ||
      (locked.firebaseUid && locked.firebaseUid !== uid)
    )
      throw new AppError("CONFLICT", "Account changed; retry recovery");
    const [bound] = await tx.select({ id: users.id }).from(users).where(eq(users.firebaseUid, uid));
    if (bound && bound.id !== row.id) throw new AppError("CONFLICT", "Identity already bound");
    await tx
      .update(users)
      .set({ firebaseUid: uid, emailVerified: true })
      .where(eq(users.id, row.id));
    await appendAudit(tx, {
      actorId: row.id,
      actorRole: row.role,
      action: "IDENTITY_RECOVERED",
      targetType: "user",
      targetId: row.id,
    });
  });
  return { recovered: true };
}
