"use client";

import { useRef, useState } from "react";
import { Alert, Button, Field, LiveRegion } from "@/components/ui";
import { ROLE_HOME, type Role } from "@/lib/nav";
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
    </form>
  );
}
