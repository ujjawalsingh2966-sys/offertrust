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
    uid = (await auth.createUser({ uid: applicationUserId, email })).uid;
  }
  if (uid !== applicationUserId) throw new Error("Provider identity requires ownership recovery");
  return auth.createCustomToken(uid);
}

/** Checks Firebase Auth directly whether `email` has been verified (used during login sync). */
export async function isFirebaseEmailVerified(
  email: string,
  applicationUserId: string,
): Promise<boolean> {
  const app = await getFirebaseApp();
  if (!app) return false;
  const { getAuth } = await import("firebase-admin/auth");
  try {
    const u = await getAuth(app).getUserByEmail(email);
    return u.uid === applicationUserId && u.emailVerified === true;
  } catch {
    return false;
  }
}

/** Verifies a Firebase ID token and returns the verified lowercase email, or null if invalid. */
export async function verifyFirebaseEmailToken(idToken: string): Promise<string | null> {
  const app = await getFirebaseApp();
  if (!app) return null;
  const { getAuth } = await import("firebase-admin/auth");
  const decoded = await getAuth(app).verifyIdToken(idToken);
  if (!decoded.email || decoded.email_verified !== true) return null;
  return decoded.email.trim().toLowerCase();
}
