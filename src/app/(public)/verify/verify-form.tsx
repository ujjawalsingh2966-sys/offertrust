"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Card, controlClass } from "@/components/ui";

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
const LABEL: Record<
  Result["status"],
  { icon: string; tone: "success" | "warning" | "danger" | "info"; text: string }
> = {
  KEY_REVOKED: {
    icon: "⚠",
    tone: "danger",
    text: "Signing key revoked. Do not rely on this signature.",
  },
  INTEGRITY_FAILED: {
    icon: "⚠",
    tone: "danger",
    text: "Integrity check failed. Do not rely on this record.",
  },
  RESTRICTED: {
    icon: "⚠",
    tone: "danger",
    text: "Issuer restricted. This offer cannot be trusted as verified.",
  },
  VERIFIED: {
    icon: "✔",
    tone: "success",
    text: "Verified: this letter matches the issuer's record.",
  },
  EXPIRED: {
    icon: "⏲",
    tone: "warning",
    text: "Expired: the letter is genuine but its offer period has ended.",
  },
  REJECTED: { icon: "✖", tone: "danger", text: "Rejected: this letter was reviewed and rejected." },
  CODE_HASH_MISMATCH: {
    icon: "⚠",
    tone: "danger",
    text: "Document does not match the issued record. Treat it as altered.",
  },
  NOT_REGISTERED: {
    icon: "?",
    tone: "warning",
    text: "Not registered: no issuer has registered this letter.",
  },
};

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function VerifyForm({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [fileName, setFileName] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkedFile, setCheckedFile] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    const hasFile = file instanceof File && file.size > 0;
    const trimmedCode = code.trim();
    if (!hasFile && !trimmedCode) {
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
          ...(trimmedCode && { code: trimmedCode }),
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

  const tone =
    result && result.signatureValid === false
      ? "danger"
      : result
        ? LABEL[result.status].tone
        : "info";

  const headline = result
    ? result.signatureValid === false
      ? "Warning: the record has an invalid digital signature. Do not rely on it."
      : result.status === "VERIFIED" && !checkedFile
        ? "Verified record: this offer code is registered. Select your PDF to check its contents."
        : LABEL[result.status].text
    : "";

  return (
    <Card className="rounded-xl p-6">
      <form onSubmit={onSubmit} className="space-y-5">
        <div>
          <label htmlFor="file" className="mb-1.5 block font-semibold text-text">
            Offer letter (PDF)
          </label>
          <div className="rounded-lg border border-dashed border-border-strong bg-bg p-4">
            <input
              id="file"
              name="file"
              type="file"
              accept="application/pdf"
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
              className="block w-full cursor-pointer text-sm text-text-muted file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-border-strong file:bg-surface file:px-4 file:py-2 file:text-sm file:font-semibold file:text-text hover:file:bg-bg"
            />
            <p className="mt-2 text-xs text-text-muted">
              {fileName
                ? `Selected: ${fileName} (SHA-256 computed locally in your browser)`
                : "Optional if checking by code alone. Max 4 MB · Never uploaded."}
            </p>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="code" className="font-semibold text-text">
              Offer code (optional)
            </label>
            <Button
              type="button"
              variant="ghost"
              className="min-h-0 px-2 py-1 text-xs font-medium"
              onClick={() => setCode("OT-2025-7K3M-Q9XA")}
            >
              Fill sample OT-2025-7K3M-Q9XA
            </Button>
          </div>
          <input
            id="code"
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            type="text"
            maxLength={40}
            placeholder="OT-2025-ABCD-EF12"
            className={`${controlClass} font-mono`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit" disabled={busy}>
            {busy ? "Verifying…" : "Verify"}
          </Button>
          {code || fileName ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setCode("");
                setFileName("");
                setResult(null);
                setMessage("");
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>

        <div aria-live="polite" role="status" className="pt-2">
          {message && !result ? <Alert tone="info" title={message} /> : null}
          {result ? (
            <Alert tone={tone} title={headline}>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {result.issuer ? (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide">Issuer</dt>
                    <dd className="font-medium">
                      {result.issuer.name}
                      {result.issuer.blacklisted &&
                        (result.issuer.underAppeal
                          ? " (on the blacklist, under appeal)"
                          : " (on the blacklist)")}
                    </dd>
                  </div>
                ) : null}
                {result.role ? (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide">Role</dt>
                    <dd className="font-medium">{result.role}</dd>
                  </div>
                ) : null}
                {result.issuedOn ? (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide">Issued on</dt>
                    <dd className="font-mono">{result.issuedOn}</dd>
                  </div>
                ) : null}
                {result.signatureValid !== undefined ? (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-wide">
                      Digital signature
                    </dt>
                    <dd className="font-mono">{result.signatureValid ? "valid" : "invalid"}</dd>
                  </div>
                ) : null}
              </dl>
              {result.status === "NOT_REGISTERED" ? (
                <p className="mt-3">
                  <Link href="/report" className="font-semibold underline">
                    Report suspected fraud
                  </Link>
                </p>
              ) : null}
            </Alert>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
