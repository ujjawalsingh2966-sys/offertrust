import type { Metadata } from "next";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Verify an offer letter" };

export default function VerifyPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold">Verify an offer letter</h1>
      <p className="mt-2 text-sm text-gray-700">
        Choose the PDF you received. Its fingerprint is computed in your browser; the file itself is
        never uploaded.
      </p>
      <VerifyForm />
    </div>
  );
}
