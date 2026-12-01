// Firebase Admin SDK — email verification only. Sessions and RBAC stay in PostgreSQL.
import type { App } from "firebase-admin/app";

let cachedApp: App | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY,
  );
}

async function getFirebaseApp(): Promise<App | null> {
  if (!isFirebaseConfigured()) return null;
  if (cachedApp) return cachedApp;
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  cachedApp =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: process.env.FIREBASE_PROJECT_ID!,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
        privateKey: process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
      }),
    });
  return cachedApp;
}

/** Ensures a Firebase user exists for `email` and returns a short-lived custom token so the client can trigger sendEmailVerification(). */
export async function createVerificationCustomToken(
  email: string,
  applicationUserId: string,
  recoveredUid?: string | null,
): Promise<string | null> {
  const app = await getFirebaseApp();
  if (!app) return null;
  const { getAuth } = await import("firebase-admin/auth");
  const auth = getAuth(app);
  let uid: string;
  try {
    uid = (await auth.getUserByEmail(email)).uid;
  } catch (error) {
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
    if (recoveredUid) throw new Error("Recovered identity is unavailable");
    uid = (await auth.createUser({ uid: applicationUserId, email })).uid;
  }
  if (uid !== (recoveredUid ?? applicationUserId))
    throw new Error("Provider identity requires ownership recovery");
  return auth.createCustomToken(uid);
}

/** Checks Firebase Auth directly whether `email` has been verified (used during login sync). */
export async function isFirebaseEmailVerified(
  email: string,
  applicationUserId: string,
  recoveredUid?: string | null,
): Promise<boolean> {
  const app = await getFirebaseApp();
  if (!app) return false;
  const { getAuth } = await import("firebase-admin/auth");
  try {
    const u = await getAuth(app).getUserByEmail(email);
    return u.uid === (recoveredUid ?? applicationUserId) && u.emailVerified === true;
  } catch {
    return false;
  }
}

/** Verifies a revocation-checked Firebase identity; callers must enforce its app binding. */
export async function verifyFirebaseEmailToken(
  idToken: string,
): Promise<{ email: string; uid: string } | null> {
  const app = await getFirebaseApp();
  if (!app) return null;
  const { getAuth } = await import("firebase-admin/auth");
  try {
    const decoded = await getAuth(app).verifyIdToken(idToken, true);
    if (!decoded.email || decoded.email_verified !== true) return null;
    return { email: decoded.email.trim().toLowerCase(), uid: decoded.uid };
  } catch {
    return null;
  }
}

/** A fresh real-provider login plus app credentials can reconcile a legacy identity.
 * Custom-token sessions cannot serve as independent ownership proof.
 */
export async function verifyRecoveryIdentity(
  idToken: string,
  email: string,
  now = Date.now(),
): Promise<string | null> {
  const app = await getFirebaseApp();
  if (!app) return null;
  const { getAuth } = await import("firebase-admin/auth");
  try {
    const auth = getAuth(app);
    const decoded = await auth.verifyIdToken(idToken, true);
    const age = now / 1000 - decoded.auth_time;
    if (
      !decoded.email_verified ||
      decoded.email?.trim().toLowerCase() !== email ||
      !Number.isFinite(age) ||
      age < 0 ||
      age > 300 ||
      decoded.firebase?.sign_in_provider !== "google.com"
    )
      return null;
    const user = await auth.getUser(decoded.uid);
    if (user.disabled || !user.emailVerified || user.email?.trim().toLowerCase() !== email)
      return null;
    return user.uid;
  } catch {
    return null;
  }
}
