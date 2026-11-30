"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";

/** A real form so it works as a button; the fetch + redirect keeps the cookie clearing on the JSON route. */
export function LogoutButton() {
  const router = useRouter();
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.push("/login");
    router.refresh();
  }
  return (
    <form action="/api/auth/logout" method="post" onSubmit={onSubmit}>
      <Button type="submit" variant="secondary">
        Log out
      </Button>
    </form>
  );
}
