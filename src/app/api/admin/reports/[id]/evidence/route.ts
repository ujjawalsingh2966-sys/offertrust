import { eq } from "drizzle-orm";
import { fraudReports } from "../../../../../../server/db/schema/fraud";
import { defineRoute } from "../../../../../../server/http/define-route";
import { AppError } from "../../../../../../server/http/errors";
import { loadDocument } from "../../../../../../server/services/document";
import { requireUuid } from "../../../../../../server/services/ids";

// Evidence is readable only by PLATFORM_ADMIN (decrypted on demand, never inline-rendered).
export const GET = defineRoute({
  roles: ["PLATFORM_ADMIN"],
  handler: async ({ params, deps }) => {
    const id = requireUuid(params.id, "Report");
    const [r] = await deps.db
      .select({ doc: fraudReports.evidenceDocumentId })
      .from(fraudReports)
      .where(eq(fraudReports.id, id))
      .limit(1);
    const doc = r?.doc ? await loadDocument(deps.db, r.doc) : null;
    if (!doc) throw new AppError("NOT_FOUND", "Evidence not found");
    return new Response(Buffer.from(doc.bytes), {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `attachment; filename="evidence-${id}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
});
