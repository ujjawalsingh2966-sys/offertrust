"use client";

import type { FirebaseApp } from "firebase/app";

let app: FirebaseApp | null = null;

function firebaseConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!apiKey || !authDomain || !projectId) return null;
  return { apiKey, authDomain, projectId };
}

async function getClientAuth() {
  const cfg = firebaseConfig();
  if (!cfg) return null;
  const { getApps, initializeApp } = await import("firebase/app");
  const { getAuth } = await import("firebase/auth");
  app = getApps()[0] ?? initializeApp(cfg);
  return getAuth(app);
}

/** Signs in with a one-time server-minted custom token and sends Firebase's verification email. */
export async function sendVerificationWithCustomToken(customToken: string): Promise<boolean> {
  const auth = await getClientAuth();
  if (!auth) return false;
  const { sendEmailVerification, signInWithCustomToken, signOut } = await import("firebase/auth");
  const cred = await signInWithCustomToken(auth, customToken);
  try {
    try {
      await sendEmailVerification(cred.user, {
        url: `${window.location.origin}/verify-email`,
      });
    } catch (error) {
      if (
        !["auth/unauthorized-continue-uri", "auth/invalid-continue-uri"].includes(
          (error as { code?: string }).code ?? "",
        )
      )
        throw error;
      // Fallback without continueUrl when the deployment domain is not yet in Firebase Authorized domains.
      await sendEmailVerification(cred.user);
    }
    return true;
  } finally {
    await signOut(auth).catch(() => {});
  }
}

/** Applies a Firebase email verification oobCode and returns true on success. */
export async function applyEmailVerificationCode(oobCode: string): Promise<boolean> {
  const auth = await getClientAuth();
  if (!auth) return false;
  const { applyActionCode } = await import("firebase/auth");
  await applyActionCode(auth, oobCode);
  return true;
}

/** Independent Google login, opt-in only; never reuse a server-minted custom session. */
export async function recoveryProofFromGoogle(): Promise<string> {
  const auth = await getClientAuth();
  if (!auth) throw new Error("Recovery provider unavailable");
  const { GoogleAuthProvider, signInWithPopup, signOut, setPersistence, inMemoryPersistence } =
    await import("firebase/auth");
  await signOut(auth);
  await setPersistence(auth, inMemoryPersistence);
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const credential = await signInWithPopup(auth, provider);
    return await credential.user.getIdToken(true);
  } finally {
    await signOut(auth).catch(() => {});
  }
}
