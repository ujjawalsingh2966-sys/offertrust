import Link from "next/link";
import { LinkButton } from "@/components/ui";
import { DemoLaunchpad } from "./demo-launchpad";

export const metadata = { title: "Verify recruitment offers" };

const PIPELINE = [
  [
    "01",
    "Issuer signs offer record",
    "Verified HR teams publish structured CTC terms and PDF hashes signed with Ed25519.",
  ],
  [
    "02",
    "Browser & forensic checks",
    "Public /verify checks SHA-256 in-browser; uploads scan metadata, whiteouts, OCR text, and payment flags.",
  ],
  [
    "03",
    "Consent & audit trail",
    "Salary data stays locked behind field-scoped candidate grants and a trigger-protected audit chain.",
  ],
] as const;

const PROMISES = [
  [
    "01",
    "Every letter is checked against the issuer's record.",
    "A letter issued through OfferTrust carries a signed fingerprint. Upload a PDF and we compare it with what the company actually issued, so an altered salary or a forged letter shows up as a mismatch.",
  ],
  [
    "02",
    "Your pay stays yours.",
    "Other parties see only whether you have more offers. Salary details are shared when you approve a specific request, for named fields and a fixed time, and you can revoke it later.",
  ],
  [
    "03",
    "Fraud decisions leave a trail.",
    "Blacklisting needs a substantiated report reviewed by a platform administrator, a different administrator decides appeals, and every action is written to a tamper-evident audit log.",
  ],
] as const;

export default function Home() {
  return (
    <div className="space-y-14 pb-6">
      <section className="grid items-start gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="inline-block rounded border border-border bg-surface px-2.5 py-1 font-mono text-xs font-medium tracking-wide text-text-muted">
            Ed25519 signatures · Consent-first pay privacy · Audit head checkpoint
          </p>
          <h1 className="mt-4 text-balance text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl">
            Know whether an offer letter is real before you act on it.
          </h1>
          <p className="mt-4 max-w-prose text-lg leading-relaxed text-text-muted">
            OfferTrust lets verified employers issue cryptographically signed offer letters and lets
            candidates, placement cells, and the public verify authenticity without exposing private
            compensation.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <LinkButton href="/verify">Verify a letter</LinkButton>
            <LinkButton href="/register" variant="secondary">
              Create an account
            </LinkButton>
          </div>
          <p className="mt-5 text-sm text-text-muted">
            No account needed to check a PDF or code. Explore the{" "}
            <Link href="/transparency">k-anonymous transparency report</Link> and{" "}
            <Link href="/blacklist">public blacklist</Link>.
          </p>
        </div>

        <aside
          aria-labelledby="pipeline-heading"
          className="rounded-xl border border-border bg-surface p-6 lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <h2 id="pipeline-heading" className="text-base font-bold">
              Verification pipeline
            </h2>
            <span className="font-mono text-xs text-text-muted">Zero-trust flow</span>
          </div>
          <ol className="mt-4 space-y-4">
            {PIPELINE.map(([step, title, desc]) => (
              <li key={step} className="flex gap-3">
                <span className="mt-0.5 font-mono text-xs font-bold tabular-nums text-primary">
                  {step}
                </span>
                <div>
                  <p className="text-sm font-semibold text-text">{title}</p>
                  <p className="text-sm leading-snug text-text-muted">{desc}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-sm">
            <span className="font-mono text-xs text-text-muted">
              Sample code: OT-2025-7K3M-Q9XA
            </span>
            <Link href="/verify/OT-2025-7K3M-Q9XA" className="font-semibold">
              Inspect verified record
            </Link>
          </div>
        </aside>
      </section>

      <DemoLaunchpad />

      <section aria-labelledby="promises" className="border-t border-border pt-10">
        <h2 id="promises" className="text-2xl font-bold tracking-tight">
          Three promises
        </h2>
        <div className="mt-6 grid gap-8 md:grid-cols-3">
          {PROMISES.map(([num, title, text]) => (
            <div key={title} className="border-t-2 border-primary pt-4">
              <p className="font-mono text-xs font-bold tabular-nums text-primary">{num}</p>
              <h3 className="mt-2 font-semibold leading-snug text-text">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
