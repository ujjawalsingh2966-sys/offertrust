import { redirect } from "next/navigation";
import { ROLE_HOME } from "@/lib/nav";
import { getCurrentUser } from "@/server/http/current-user";

export default async function Home() {
  const user = await getCurrentUser();
  redirect(user ? ROLE_HOME[user.role] : "/login");
}
