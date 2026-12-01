"use client";

import { useState } from "react";

type Result = {
  status:
    | "VERIFIED"
    | "EXPIRED"
    | "REJECTED"
    | "CODE_HASH_MISMATCH"
    | "NOT_REGISTERED"
    | "INTEGRITY_FAILED"
    | "RESTRICTED"
    | "KEY_REVOKED";
  issuer?: { name: string; blacklisted: boolean; underAppeal?: boolean };
  role?: string;
  issuedOn?: string;
  signatureValid?: boolean;
};

// Status is conveyed by icon and text, never by colour alone.
const LABEL: Record<Result["status"], { icon: string; text: string }> = {
  KEY_REVOKED: { icon: "⚠", text: "Signing key revoked. Do not rely on this signature." },
  INTEGRITY_FAILED: { icon: "⚠", text: "Integrity check failed. Do not rely on this record." },
  RESTRICTED: { icon: "⚠", text: "Issuer restricted. This offer cannot be trusted as verified." },
  VERIFIED: { icon: "✔", text: "Verified: this letter matches the issuer's record." },
  EXPIRED: { icon: "⏲", text: "Expired: the letter is genuine but its offer period has ended." },
  REJECTED: { icon: "✖", text: "Rejected: this letter was reviewed and rejected." },
  CODE_HASH_MISMATCH: {
    icon: "⚠",
    text: "Document does not match the issued record. Treat it as altered.",
  },
  NOT_REGISTERED: { icon: "?", text: "Not registered: no issuer has registered this letter." },
};

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function VerifyForm({ initialCode = "" }: { initialCode?: string }) {
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkedFile, setCheckedFile] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    const hasFile = file instanceof File && file.size > 0;
    const code = String(form.get("code") ?? "").trim();
    if (!hasFile && !code) {
      setResult(null);
      setMessage("Enter an offer code or choose a PDF file.");
      return;
    }
    if (hasFile && file.size > 4 * 1024 * 1024) {
      setResult(null);
      setMessage("Choose a PDF up to 4 MB.");
      return;
    }
    setCheckedFile(hasFile);
    setBusy(true);
    setResult(null);
    setMessage("Checking…");
    try {
      const res = await fetch("/api/public/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(hasFile && { sha256: await sha256Hex(file) }),
          ...(code && { code }),
        }),
      });
      if (res.status === 429) return setMessage("Too many checks. Please wait a few minutes.");
      if (!res.ok) return setMessage("The check failed. Please try again.");
      const data = (await res.json()) as Result;
      setResult(data);
      setMessage("");
    } catch {
      setMessage("The check failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div>
        <label htmlFor="file" className="block text-sm font-medium">
          Offer letter (PDF)
        </label>
        <input
          id="file"
          name="file"
          type="file"
          accept="application/pdf"
          className="mt-1 block w-full text-sm"
        />
      </div>
      <div>
        <label htmlFor="code" className="block text-sm font-medium">
          Offer code (optional)
        </label>
        <input
          id="code"
          name="code"
          defaultValue={initialCode}
          type="text"
          maxLength={40}
          placeholder="OT-2025-ABCD-EF12"
          className="mt-1 block min-h-11 w-full rounded border border-gray-400 px-2 py-1 text-sm"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 rounded bg-gray-900 px-4 py-2 text-sm text-white disabled:opacity-60"
      >
        Verify
      </button>
      <div aria-live="polite" role="status" className="text-sm">
        {message}
        {result && (
          <div className="rounded border border-gray-400 p-3">
            <p className="font-medium">
              <span aria-hidden="true">{LABEL[result.status].icon} </span>
              {result.signatureValid === false
                ? "Warning: the record has an invalid digital signature. Do not rely on it."
                : result.status === "VERIFIED" && !checkedFile
                  ? "Verified record: this offer code is registered. Select your PDF to check its contents."
                  : LABEL[result.status].text}
            </p>
            {result.issuer && (
              <p className="mt-2">
                Issuer: {result.issuer.name}
                {result.issuer.blacklisted &&
                  (result.issuer.underAppeal
                    ? " (on the blacklist, under appeal)"
                    : " (on the blacklist)")}
              </p>
            )}
            {result.role && <p>Role: {result.role}</p>}
            {result.issuedOn && <p>Issued on: {result.issuedOn}</p>}
            {result.signatureValid !== undefined && (
              <p>Digital signature: {result.signatureValid ? "valid" : "invalid"}</p>
            )}
            {result.status === "NOT_REGISTERED" && (
              <p className="mt-2">
                <a className="underline" href="/report">
                  Report suspected fraud
                </a>
              </p>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
