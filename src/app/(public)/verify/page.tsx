import type { Metadata } from "next";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Verify an offer letter" };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold">Verify an offer letter</h1>
      <p className="mt-2 text-sm text-text-muted">
        Enter an offer code to check its record, or choose your PDF to verify the exact document.
        The PDF fingerprint is computed in your browser; the file itself is never uploaded.
      </p>
      <VerifyForm initialCode={typeof code === "string" ? code.slice(0, 40) : ""} />
    </div>
  );
}
