import { z } from "zod";
import { defineRoute } from "../../../../server/http/define-route";
import { AppError } from "../../../../server/http/errors";
import { loadDocument } from "../../../../server/services/document";
import { canReadDocument } from "../../../../server/services/offers";

export const GET = defineRoute({
  roles: "ANY_AUTHENTICATED",
  handler: async ({ actor, params, deps }) => {
    const id = z.uuid().safeParse(params.id);
    if (!id.success || !(await canReadDocument(deps.db, actor, id.data))) {
      throw new AppError("NOT_FOUND", "Document not found");
    }
    const doc = await loadDocument(deps.db, id.data);
    if (!doc) throw new AppError("NOT_FOUND", "Document not found");
    return new Response(Buffer.from(doc.bytes), {
      headers: {
        "Content-Type": doc.mime,
        "Content-Disposition": `attachment; filename="document-${id.data}.pdf"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  },
});
