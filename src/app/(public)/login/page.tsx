import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="Log in" />
      <LoginForm />
      <p className="mt-6">
        New here? <Link href="/register">Create an account</Link>.
      </p>
    </div>
  );
}
