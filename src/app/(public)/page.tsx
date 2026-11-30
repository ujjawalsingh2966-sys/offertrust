import Link from "next/link";
import { LinkButton } from "@/components/ui";

export const metadata = { title: "Verify recruitment offers" };

const PROMISES = [
  [
    "Every letter is checked against the issuer's record.",
    "A letter issued through OfferTrust carries a signed fingerprint. Upload a PDF and we compare it with what the company actually issued, so an altered salary or a forged letter shows up as a mismatch.",
  ],
  [
    "Your pay stays yours.",
    "Other parties see only whether you have more offers. Salary details are shared when you approve a specific request, for named fields and a fixed time, and you can revoke it later.",
  ],
  [
    "Fraud decisions leave a trail.",
    "Blacklisting needs a substantiated report reviewed by a platform administrator, a different administrator decides appeals, and every action is written to a tamper-evident audit log.",
  ],
] as const;

export default function Home() {
  return (
    <div>
      <section className="max-w-3xl">
        <h1 className="text-4xl font-bold leading-tight tracking-tight">
          Know whether an offer letter is real before you act on it.
        </h1>
        <p className="mt-4 text-lg text-text-muted">
          OfferTrust lets companies issue verifiable offer letters and lets candidates, colleges and
          the public check them. It exists to stop fake offers, altered salaries and pay-to-join
          scams.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <LinkButton href="/verify">Verify a letter</LinkButton>
          <LinkButton href="/register" variant="secondary">
            Create an account
          </LinkButton>
        </div>
      </section>
      <section aria-labelledby="promises" className="mt-12">
        <h2 id="promises" className="text-2xl font-bold">
          Three promises
        </h2>
        <ol className="mt-4 grid max-w-3xl list-decimal gap-6 pl-6">
          {PROMISES.map(([title, text]) => (
            <li key={title} className="pl-2">
              <p className="font-semibold">{title}</p>
              <p className="text-text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <p className="mt-10 max-w-3xl text-text-muted">
        You can check a letter without an account. Looking for a company&apos;s track record? See
        the <Link href="/blacklist">public blacklist</Link> and the{" "}
        <Link href="/transparency">transparency report</Link>.
      </p>
    </div>
  );
}
