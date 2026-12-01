import type { Metadata } from "next";
import { VerifyView } from "../verify-view";

export const metadata: Metadata = { title: "Verify an offer letter" };

function decodeCode(raw: string): string {
  try {
    return decodeURIComponent(raw).slice(0, 40);
  } catch {
    return raw.slice(0, 40);
  }
}

export default async function VerifyCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <VerifyView initialCode={decodeCode(code)} />;
}
