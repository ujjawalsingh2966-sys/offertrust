"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Alert, Button, Field, LiveRegion } from "@/components/ui";
import { sendVerificationWithCustomToken } from "@/lib/firebase-client";
import { postJson } from "@/lib/post-json";

type Option = { id: string; name: string };
type Role = "CANDIDATE" | "HR" | "COMPANY_ADMIN";

const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const opt = (form: FormData, k: string) => str(form, k) || undefined;

function body(role: Role, form: FormData) {
  const common = {
    role,
    fullName: str(form, "fullName"),
    email: str(form, "email"),
    password: String(form.get("password") ?? ""),
  };
  if (role === "CANDIDATE") {
    const year = opt(form, "graduationYear");
    return {
      ...common,
      institutionId: str(form, "institutionId"),
      academicProgram: opt(form, "academicProgram"),
      graduationYear: year ? Number(year) : undefined,
    };
  }
  if (role === "HR") return { ...common, orgId: str(form, "orgId") };
  return {
    ...common,
    legalName: str(form, "legalName"),
    emailDomain: str(form, "emailDomain"),
    website: opt(form, "website"),
  };
}

export function RegisterForm({ institutions, orgs }: { institutions: Option[]; orgs: Option[] }) {
  const [role, setRole] = useState<Role>("CANDIDATE");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setFields({});
    const res = await postJson<{ userId: string; firebaseCustomToken?: string }>(
      "/api/auth/register",
      body(role, new FormData(e.currentTarget)),
    );
    if (res.ok && res.data.firebaseCustomToken) {
      const sent = await sendVerificationWithCustomToken(res.data.firebaseCustomToken).catch(
        () => false,
      );
      setVerifySent(sent);
    }
    setBusy(false);
    if (res.ok) return setDone(true);
    setFields(res.fields);
    setError(res.message);
    queueMicrotask(() => alertRef.current?.focus());
  }

  if (done) {
    return (
      <LiveRegion>
        <Alert tone="success" title="Account created.">
          {verifySent
            ? "We sent a verification email to your inbox — verify it before logging in. "
            : "If email verification is required, delivery was not confirmed. Use Resend verification on the login page. "}
          {role === "CANDIDATE"
            ? ""
            : "Your access starts once an administrator approves your organization or membership. "}
          <Link href="/login">Log in to continue</Link>.
        </Alert>
      </LiveRegion>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div ref={alertRef} tabIndex={-1}>
        <LiveRegion>{busy ? "Creating your account…" : null}</LiveRegion>
        {error ? (
          <Alert tone="danger" title={error}>
            {Object.keys(fields).length ? "Fix the highlighted fields below." : null}
          </Alert>
        ) : null}
      </div>
      <Field
        as="select"
        label="I am registering as"
        name="role"
        value={role}
        onChange={(e) => setRole(e.target.value as Role)}
      >
        <option value="CANDIDATE">A candidate</option>
        <option value="HR">HR at a verified company</option>
        <option value="COMPANY_ADMIN">A company administrator (new company)</option>
      </Field>
      <Field
        label="Full name"
        name="fullName"
        autoComplete="name"
        required
        error={fields.fullName}
      />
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
        autoComplete="new-password"
        required
        hint="Use at least 10 characters."
        error={fields.password}
      />
      {role === "CANDIDATE" ? (
        <>
          <Field
            as="select"
            label="Institution"
            name="institutionId"
            required
            error={fields.institutionId}
          >
            <option value="">Select your institution</option>
            {institutions.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Field>
          <Field label="Academic program" name="academicProgram" error={fields.academicProgram} />
          <Field
            label="Graduation year"
            name="graduationYear"
            type="number"
            min={1950}
            max={2100}
            error={fields.graduationYear}
          />
        </>
      ) : null}
      {role === "HR" ? (
        <Field
          as="select"
          label="Company"
          name="orgId"
          required
          hint="Only verified companies are listed. A company administrator approves your membership."
          error={fields.orgId}
        >
          <option value="">Select your company</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Field>
      ) : null}
      {role === "COMPANY_ADMIN" ? (
        <>
          <Field label="Company legal name" name="legalName" required error={fields.legalName} />
          <Field
            label="Company email domain"
            name="emailDomain"
            placeholder="example.com"
            required
            hint="A platform administrator verifies the domain before your company can issue offers."
            error={fields.emailDomain}
          />
          <Field
            label="Website"
            name="website"
            type="url"
            placeholder="https://example.com"
            error={fields.website}
          />
        </>
      ) : null}
      <Button type="submit" disabled={busy}>
        {busy ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
