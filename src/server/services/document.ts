import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { documents } from "../db/schema/documents";
import { env } from "../env";
import { decrypt, encrypt } from "../security/crypto";

export type DocumentKind = "OFFER_LETTER" | "EVIDENCE";

function key(): Buffer {
  const k = env.DOCUMENT_ENCRYPTION_KEY;
  if (!k) throw new Error("DOCUMENT_ENCRYPTION_KEY is not configured");
  return k;
}

const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Encrypts per file (AES-256-GCM); `sha256` is of the plaintext (45.1-45.2). */
export async function storeDocument(
  tx: Tx | Db,
  input: { bytes: Uint8Array; mime: string; kind: DocumentKind },
): Promise<{ id: string; sha256: string }> {
  const sha256 = sha256Hex(input.bytes);
  const { ciphertext, iv, tag } = encrypt(input.bytes, key());
  const [row] = await tx
    .insert(documents)
    .values({
      ciphertext,
      iv,
      tag,
      sha256,
      size: input.bytes.byteLength,
      mime: input.mime,
      kind: input.kind,
    })
    .returning({ id: documents.id });
  return { id: row.id, sha256 };
}

/** Null when missing or undecryptable or the plaintext no longer matches its hash; never partial bytes. */
export async function loadDocument(
  db: Db,
  id: string,
): Promise<{ bytes: Uint8Array; mime: string; kind: string; sha256: string } | null> {
  const [row] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  if (!row) return null;
  try {
    const bytes = decrypt(
      {
        ciphertext: Buffer.from(row.ciphertext),
        iv: Buffer.from(row.iv),
        tag: Buffer.from(row.tag),
      },
      key(),
    );
    if (sha256Hex(bytes) !== row.sha256) return null;
    return { bytes, mime: row.mime, kind: row.kind, sha256: row.sha256 };
  } catch {
    return null;
  }
}
