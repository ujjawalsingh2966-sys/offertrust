import type { Metadata } from "next";
import { VerifyView } from "./verify-view";

export const metadata: Metadata = { title: "Verify an offer letter" };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  return <VerifyView initialCode={typeof code === "string" ? code.slice(0, 40) : ""} />;
}
