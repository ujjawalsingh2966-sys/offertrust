"use client";

import { useRef, useState } from "react";
import { Alert, Button, Card, Field, LiveRegion } from "@/components/ui";
import { ROLE_HOME, type Role } from "@/lib/nav";
import { recoveryProofFromGoogle, sendVerificationWithCustomToken } from "@/lib/firebase-client";
import { postJson } from "@/lib/post-json";

const DEMO_ACCOUNTS = [
  {
    role: "Candidate",
    email: "asha@students.example",
    summary: "View & upload offer letters, accept offers, and manage HR consent.",
  },
  {
    role: "HR",
    email: "hr@acme.example",
    summary: "Issue cryptographically signed offers, review uploads, and request consent.",
  },
  {
    role: "Company Admin",
    email: "companyadmin@acme.example",
    summary: "Approve or revoke organization HR memberships and inspect org offers.",
  },
  {
    role: "Placement Coordinator",
    email: "coordinator@demo-institute.example",
    summary: "Inspect k-anonymous placement outcomes scoped to Demo Institute.",
  },
  {
    role: "Platform Admin",
    email: "admin@offertrust.demo",
    summary: "Verify org applications, decide fraud reports/appeals, and check audit chain.",
  },
] as const;

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const alertRef = useRef<HTMLDivElement>(null);

  function fillDemo(demoEmail: string) {
    setEmail(demoEmail);
    const localDefault = process.env.NODE_ENV !== "production" ? "Demo@12345!" : "";
    const configured = process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? localDefault;
    if (configured) setPassword(configured);
  }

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
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fields.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={fields.password}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Log in"}
        </Button>
        <Button
          type="button"
          variant="secondary"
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
            variant="secondary"
            disabled={busy}
            onClick={(e) => {
              if (e.currentTarget.form) void recover(e.currentTarget.form);
            }}
          >
            Recover legacy identity with Google
          </Button>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-text-muted">
        Enter your account email and password to sign in or resend verification.
      </p>
      <Card className="mt-6">
        <h2 className="text-lg font-semibold">Evaluator demo accounts</h2>
        <p className="mt-1 text-sm text-text-muted">
          Pre-seeded accounts across all five roles. Local/CI password is <code>Demo@12345!</code>;
          on hosted deployments use the configured <code>SEED_PASSWORD</code> or register a real
          email.
        </p>
        <ul className="mt-4 divide-y divide-border">
          {DEMO_ACCOUNTS.map((acc) => (
            <li key={acc.email} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {acc.role}{" "}
                  <span className="font-mono text-sm font-normal text-text-muted">
                    ({acc.email})
                  </span>
                </p>
                <p className="text-sm text-text-muted">{acc.summary}</p>
              </div>
              <Button type="button" variant="secondary" onClick={() => fillDemo(acc.email)}>
                Use {acc.role}
              </Button>
            </li>
          ))}
        </ul>
      </Card>
    </form>
  );
}
