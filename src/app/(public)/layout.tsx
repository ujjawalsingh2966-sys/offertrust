import { PublicShell } from "@/components/app-shell";
import { getCurrentUser } from "@/server/http/current-user";

export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  return <PublicShell user={await getCurrentUser().catch(() => null)}>{children}</PublicShell>;
}
