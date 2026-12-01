"use client";

import { useRef, useState } from "react";
import { Alert, Button, Field, LiveRegion } from "@/components/ui";
import { ROLE_HOME, type Role } from "@/lib/nav";
import { recoveryProofFromGoogle, sendVerificationWithCustomToken } from "@/lib/firebase-client";
import { postJson } from "@/lib/post-json";

export function LoginForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const alertRef = useRef<HTMLDivElement>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    setFields({});
    const res = await postJson<{ user: { role: Role } }>("/api/auth/login", {
      email: form.get("email"),
      password: form.get("password"),
    });
    if (res.ok) {
      window.location.assign(ROLE_HOME[res.data.user.role]);
      return;
    }
    setBusy(false);
    setFields(res.fields);
    setError(res.message);
    queueMicrotask(() => alertRef.current?.focus());
  }

  async function resend(form: HTMLFormElement) {
    setBusy(true);
    setError("");
    try {
      const data = new FormData(form);
      const response = await postJson<{ firebaseCustomToken: string }>(
        "/api/auth/resend-verification",
        { email: data.get("email"), password: data.get("password") },
      );
      if (!response.ok) {
        setError(response.message);
        return;
      }
      const sent = await sendVerificationWithCustomToken(response.data.firebaseCustomToken);
      setError(
        sent
          ? "Verification email sent. Check your inbox before logging in."
          : "Verification unavailable. Retry later; your account is preserved.",
      );
    } catch {
      setError("Could not send verification email. Retry later; your account is preserved.");
    } finally {
      setBusy(false);
    }
  }
  async function recover(form: HTMLFormElement) {
    setBusy(true);
    setError("");
    try {
      const data = new FormData(form);
      const idToken = await recoveryProofFromGoogle();
      const response = await postJson<{ recovered: boolean }>("/api/auth/recover-identity", {
        email: data.get("email"),
        password: data.get("password"),
        idToken,
      });
      setError(
        response.ok
          ? "Identity recovered. Sign in with your application password."
          : response.message,
      );
    } catch {
      setError(
        "Recovery unavailable. Use the matching Google mailbox; contact support if its provider is not enabled.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit} noValidate>
      <div ref={alertRef} tabIndex={-1}>
        <LiveRegion>{busy ? "Signing in…" : null}</LiveRegion>
        {error ? <Alert tone="danger" title={error} /> : null}
      </div>
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        required
        error={fields.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={fields.password}
      />
      <Button type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Log in"}
      </Button>
      <Button
        type="button"
        disabled={busy}
        onClick={(e) => {
          if (e.currentTarget.form) void resend(e.currentTarget.form);
        }}
      >
        Resend verification email
      </Button>
      {process.env.NEXT_PUBLIC_FIREBASE_RECOVERY_GOOGLE_ENABLED === "true" ? (
        <Button
          type="button"
          disabled={busy}
          onClick={(e) => {
            if (e.currentTarget.form) void recover(e.currentTarget.form);
          }}
        >
          Recover legacy identity with Google
        </Button>
      ) : null}
      <p className="mt-3 text-sm">Enter your account email and password to resend verification.</p>
    </form>
  );
}
