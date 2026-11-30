"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Alert, PageHeader } from "@/components/ui";
import { applyEmailVerificationCode } from "@/lib/firebase-client";

function VerifyEmailInner() {
  const params = useSearchParams();
  const oobCode = params.get("oobCode");
  const [status, setStatus] = useState<"verifying" | "verified" | "error">("verifying");

  useEffect(() => {
    let active = true;
    if (!oobCode) {
      queueMicrotask(() => {
        if (active) setStatus("verified");
      });
      return;
    }
    applyEmailVerificationCode(oobCode)
      .then((ok) => {
        if (active) setStatus(ok ? "verified" : "error");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, [oobCode]);

  if (status === "verifying") {
    return <Alert tone="info" title="Verifying your email address…" />;
  }
  if (status === "error") {
    return (
      <Alert tone="danger" title="This verification link is invalid or expired.">
        Try logging in or registering again. <Link href="/login">Go to log in</Link>.
      </Alert>
    );
  }
  return (
    <Alert tone="success" title="Email verified.">
      Your email address has been confirmed. <Link href="/login">Log in to continue</Link>.
    </Alert>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="max-w-xl">
      <PageHeader
        title="Verify your email"
        description="Confirm your email address to activate your OfferTrust account."
      />
      <Suspense fallback={<Alert tone="info" title="Verifying your email address…" />}>
        <VerifyEmailInner />
      </Suspense>
    </div>
  );
}
