import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { ProfileSettings } from "@/components/roles/profile-settings";
import { getDb } from "@/server/db/client";
import { getCurrentUser } from "@/server/http/current-user";
import { getProfile } from "@/server/services/profile";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const profile = await getProfile(getDb(), user);
  return (
    <>
      <PageHeader
        title="Profile and privacy"
        description="Keep your details up to date and choose how recruiters can discover you."
      />
      <ProfileSettings profile={profile} />
    </>
  );
}
