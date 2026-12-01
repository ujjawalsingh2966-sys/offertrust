"use client";

import { useRef, useState } from "react";
import { Alert, Button, LiveRegion } from "@/components/ui";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, type DemoAccount } from "@/lib/demo-accounts";
import { ROLE_HOME, type Role } from "@/lib/nav";
import { postJson } from "@/lib/post-json";

function DemoAccountCard({
  account,
  busyEmail,
  onSignIn,
}: {
  account: DemoAccount;
  busyEmail: string | null;
  onSignIn: (account: DemoAccount) => void;
}) {
  const isThisBusy = busyEmail === account.email;
  const anyBusy = busyEmail !== null;

  return (
    <article className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 transition-colors hover:border-border-strong">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-block rounded border border-border bg-bg px-2 py-0.5 text-xs font-semibold tracking-wide text-text">
            {account.role}
          </span>
          <span className="text-xs font-medium text-text-muted">{account.persona}</span>
        </div>
        <h3 className="mt-3 text-lg font-semibold leading-snug text-text">{account.highlights}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-text-muted">{account.summary}</p>
        <p className="mt-3 truncate rounded bg-bg px-2.5 py-1.5 font-mono text-xs text-text-muted">
          {account.email}
        </p>
      </div>
      <div className="mt-4 pt-1">
        <Button
          type="button"
          variant="secondary"
          disabled={anyBusy}
          className="w-full transition-transform active:scale-[0.99]"
          onClick={() => onSignIn(account)}
        >
          {isThisBusy
            ? `Signing in as ${account.actionLabel}…`
            : `Sign in as ${account.actionLabel}`}
        </Button>
      </div>
    </article>
  );
}

export function DemoLaunchpad() {
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [error, setError] = useState("");
  const alertRef = useRef<HTMLDivElement>(null);

  const coreRoles = DEMO_ACCOUNTS.slice(0, 2);
  const oversightRoles = DEMO_ACCOUNTS.slice(2);

  async function signInDemo(account: DemoAccount) {
    setBusyEmail(account.email);
    setError("");
    const res = await postJson<{ user: { role: Role } }>("/api/auth/login", {
      email: account.email,
      password: DEMO_PASSWORD,
    });
    if (res.ok) {
      window.location.assign(ROLE_HOME[res.data.user.role]);
      return;
    }
    setBusyEmail(null);
    setError(res.message);
    queueMicrotask(() => alertRef.current?.focus());
  }

  return (
    <section aria-labelledby="demo-launchpad" className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="max-w-2xl">
          <h2 id="demo-launchpad" className="text-2xl font-bold tracking-tight">
            Evaluator demo launchpad
          </h2>
          <p className="mt-1 text-text-muted">
            Jump straight into any of the five pre-seeded roles with one click, or inspect the
            credentials below to test manually.
          </p>
        </div>
        <div className="rounded-md border border-border bg-surface px-3 py-2 text-sm">
          <span className="text-text-muted">Shared demo password: </span>
          <code className="font-mono font-semibold text-text">{DEMO_PASSWORD}</code>
        </div>
      </div>

      <div ref={alertRef} tabIndex={-1} className="mt-4">
        <LiveRegion>{busyEmail ? "Signing in to demo workspace…" : null}</LiveRegion>
        {error ? <Alert tone="danger" title={error} /> : null}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {coreRoles.map((account) => (
          <DemoAccountCard
            key={account.email}
            account={account}
            busyEmail={busyEmail}
            onSignIn={signInDemo}
          />
        ))}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {oversightRoles.map((account) => (
          <DemoAccountCard
            key={account.email}
            account={account}
            busyEmail={busyEmail}
            onSignIn={signInDemo}
          />
        ))}
      </div>
    </section>
  );
}
