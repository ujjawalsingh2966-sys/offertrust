import type { Metadata } from "next";
import { LinkButton, PageHeader } from "@/components/ui";
import { ROLE_HOME } from "@/lib/nav";
import { getCurrentUser } from "@/server/http/current-user";

export const metadata: Metadata = { title: "Not permitted" };

export default async function Forbidden() {
  const user = await getCurrentUser();
  return (
    <>
      <PageHeader
        title="You don't have access to this page"
        description="Your role isn't permitted to view it."
      />
      {user ? <LinkButton href={ROLE_HOME[user.role]}>Go to my workspace</LinkButton> : null}
    </>
  );
}
