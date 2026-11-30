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

/**
 * Ensures a Firebase Auth user exists for `email` and generates a verification link.
 * shortcut: logs/returns the Firebase action link; wire an SMTP/SES mailer if custom HTML delivery is needed.
 */
export async function sendVerificationEmail(
  email: string,
  verifyUrl: string,
): Promise<string | null> {
  const app = await getFirebaseApp();
  if (!app) return null;
  const { getAuth } = await import("firebase-admin/auth");
  const auth = getAuth(app);
  try {
    await auth.getUserByEmail(email);
  } catch {
    await auth.createUser({ email });
  }
  const link = await auth.generateEmailVerificationLink(email, { url: verifyUrl });
  console.info("[firebase] email verification link generated for", email);
  return link;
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
