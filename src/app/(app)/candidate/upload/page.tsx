import { UploadForm } from "@/components/roles/upload-form";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/server/http/current-user";

export const metadata = { title: "Upload an offer letter" };

export const dynamic = "force-dynamic";

export default async function UploadPage() {
  await requireRole(["CANDIDATE"]);
  return (
    <>
      <PageHeader
        title="Upload an offer letter"
        description="We read the letter, compare it with the issuer's records and tell you what we found and why."
      />
      <UploadForm />
    </>
  );
}
