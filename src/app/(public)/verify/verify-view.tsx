import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { VerifyForm } from "./verify-form";

const OUTCOMES = [
  ["VERIFIED", "Hash & Ed25519 signature match the employer's signed issuance record."],
  [
    "CODE_HASH_MISMATCH",
    "Offer code exists, but the PDF bytes differ — salary or text was altered.",
  ],
  ["KEY_REVOKED", "Issuer rotated or revoked the historical key; rely only on current letters."],
  ["NOT_REGISTERED", "Neither the PDF hash nor code is registered by any verified issuer."],
] as const;

export function VerifyView({ initialCode = "" }: { initialCode?: string }) {
  return (
    <div className="space-y-8 pb-6">
      <div>
        <p className="mb-3 inline-block rounded border border-border bg-surface px-2.5 py-1 font-mono text-xs font-medium tracking-wide text-text-muted">
          Browser SHA-256 · Ed25519 Signature Check
        </p>
        <PageHeader
          title="Verify an offer letter"
          description="Enter an offer code to check its registered record, or choose your PDF to verify exact file integrity. Your PDF fingerprint is computed in-browser; the document itself is never uploaded."
        />
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <VerifyForm initialCode={initialCode} />
        </div>

        <aside aria-labelledby="verify-guide" className="lg:col-span-5">
          <Card className="rounded-xl p-6">
            <h2 id="verify-guide" className="text-base font-bold">
              What this check proves
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-text-muted">
              Code-only lookups confirm an issuer registered the offer. Attaching the PDF proves
              every rupee, date, and clause matches the signed original byte-for-byte.
            </p>
            <dl className="mt-5 space-y-3 border-t border-border pt-4 text-sm">
              {OUTCOMES.map(([code, meaning]) => (
                <div key={code}>
                  <dt className="font-mono text-xs font-bold text-primary">{code}</dt>
                  <dd className="mt-0.5 text-text-muted">{meaning}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap gap-4 border-t border-border pt-4 text-sm">
              <Link href="/blacklist" className="font-semibold">
                Check public blacklist
              </Link>
              <Link href="/transparency" className="font-semibold">
                View pay transparency
              </Link>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}
