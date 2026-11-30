import { AppError } from "../../../server/http/errors";
import { defineRoute, jsonOk } from "../../../server/http/define-route";
import { PDF_MAX_BYTES } from "../../../server/integrations/pdf-text";
import { processUpload } from "../../../server/services/upload";

// Multipart framing adds a little to the 4 MB file; reject on the declared length before buffering.
const MAX_REQUEST_BYTES = PDF_MAX_BYTES + 64 * 1024;

export const POST = defineRoute({
  roles: ["CANDIDATE"],
  rateLimit: "upload",
  handler: async ({ actor, deps, request }) => {
    if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) {
      throw new AppError("PAYLOAD_TOO_LARGE", "File is larger than 4 MB");
    }
    let file: FormDataEntryValue | null;
    try {
      file = (await request.formData()).get("file");
    } catch {
      throw new AppError("VALIDATION_ERROR", "Expected multipart form data");
    }
    if (!(file instanceof File)) throw new AppError("VALIDATION_ERROR", "A PDF file is required");
    if (file.size > PDF_MAX_BYTES)
      throw new AppError("PAYLOAD_TOO_LARGE", "File is larger than 4 MB");
    const outcome = await processUpload(
      deps.db,
      { id: actor.id, email: actor.email },
      new Uint8Array(await file.arrayBuffer()),
      {
        gemini: {
          apiKey: process.env.GEMINI_API_KEY,
          model: process.env.GEMINI_MODEL,
        },
      },
    );
    return jsonOk(outcome, outcome.created ? 201 : 200);
  },
});
