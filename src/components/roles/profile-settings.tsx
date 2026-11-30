"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Field, LiveRegion } from "@/components/ui";
import { postJson } from "@/lib/post-json";
import type { Profile } from "@/server/services/profile";

export function ProfileSettings({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const alertRef = useRef<HTMLDivElement>(null);
  const candidate = profile.role === "CANDIDATE";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setSaved(false);
    setError("");
    setFields({});
    const year = String(form.get("graduationYear") ?? "").trim();
    const result = await postJson(
      "/api/me",
      {
        fullName: form.get("fullName"),
        ...(candidate
          ? {
              academicProgram: String(form.get("academicProgram") ?? "").trim() || null,
              graduationYear: year ? Number(year) : null,
              privacyDiscoverable: form.has("privacyDiscoverable"),
            }
          : {}),
      },
      "PATCH",
    );
    setBusy(false);
    if (result.ok) {
      setSaved(true);
      router.refresh();
    } else {
      setError(result.message);
      setFields(result.fields);
      queueMicrotask(() => alertRef.current?.focus());
    }
  }

  return (
    <Card className="max-w-2xl" aria-label="Profile settings">
      <p className="mb-6 text-text-muted">
        Signed in as <span className="font-semibold text-text">{profile.email}</span>
      </p>
      <form onSubmit={save} noValidate>
        <div ref={alertRef} tabIndex={-1}>
          {error ? <Alert tone="danger" title={error} /> : null}
        </div>
        <Field
          label="Full name"
          name="fullName"
          autoComplete="name"
          defaultValue={profile.fullName}
          required
          maxLength={200}
          error={fields.fullName}
        />
        {candidate ? (
          <>
            <Field
              label="Academic program"
              name="academicProgram"
              defaultValue={profile.academicProgram ?? ""}
              maxLength={200}
              error={fields.academicProgram}
            />
            <Field
              label="Graduation year"
              name="graduationYear"
              type="number"
              min={1950}
              max={2100}
              defaultValue={profile.graduationYear ?? ""}
              error={fields.graduationYear}
            />
            <fieldset className="my-6 border-t border-border pt-5">
              <legend className="font-semibold">Recruiter visibility</legend>
              <label className="my-3 flex items-start gap-3" htmlFor="privacyDiscoverable">
                <input
                  id="privacyDiscoverable"
                  name="privacyDiscoverable"
                  type="checkbox"
                  defaultChecked={profile.privacyDiscoverable}
                  aria-describedby="visibility-hint"
                  className="mt-1 size-5"
                />
                <span>Allow related recruiters to check whether I hold other verified offers</span>
              </label>
              <p id="visibility-hint" className="text-sm text-text-muted">
                Turn this off to hide your profile from recruiter candidate checks. Compensation is
                shared only through your approved consent grants.
              </p>
              <p className="mt-3 text-sm">
                <Link href="/candidate/consent">Review or revoke existing sharing permissions</Link>
              </p>
            </fieldset>
          </>
        ) : null}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : "Save profile"}
        </Button>
        <LiveRegion>{saved ? "Profile saved." : busy ? "Saving profile..." : null}</LiveRegion>
      </form>
    </Card>
  );
}
