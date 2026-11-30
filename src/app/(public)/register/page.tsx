import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { dbReady, getDb } from "@/server/db/client";
import { listInstitutions } from "@/server/services/auth";
import { listVerifiedOrgs } from "@/server/services/organization";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  await dbReady();
  const db = getDb();
  const [institutions, orgs] = await Promise.all([listInstitutions(db), listVerifiedOrgs(db)]);
  return (
    <div className="max-w-xl">
      <PageHeader
        title="Create an account"
        description="Choose the role that matches how you will use OfferTrust. Platform administrators and placement coordinators are set up by the platform team."
      />
      <RegisterForm
        institutions={institutions}
        orgs={orgs.map((o) => ({ id: o.id, name: `${o.legalName} (${o.emailDomain})` }))}
      />
      <p className="mt-6">
        Already registered? <Link href="/login">Log in</Link>.
      </p>
    </div>
  );
}
