import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign as edSign,
  verify as edVerify,
  type KeyObject,
} from "node:crypto";

export type SigningPayload = {
  offerCode: string;
  letterHash: string;
  organizationId: string;
  issueDate: string;
};

/** Reads the Ed25519 private key given as base64 PKCS8 DER. Throws without echoing the value. */
export function parsePrivateKey(base64Der: string): KeyObject {
  try {
    const key = createPrivateKey({
      key: Buffer.from(base64Der, "base64"),
      format: "der",
      type: "pkcs8",
    });
    if (key.asymmetricKeyType === "ed25519") return key;
  } catch {
    // fall through to the generic error
  }
  throw new Error("Signing key must be a base64 PKCS8 Ed25519 private key");
}

// A JSON array in fixed field order is unambiguous: no field can bleed into another.
function canonical(p: SigningPayload): Buffer {
  return Buffer.from(JSON.stringify([p.offerCode, p.letterHash, p.organizationId, p.issueDate]));
}

export function getPublicKeyPem(privateKeyBase64: string): string {
  return createPublicKey(parsePrivateKey(privateKeyBase64))
    .export({ type: "spki", format: "pem" })
    .toString();
}

/** Returns a base64 Ed25519 signature (10.4). */
export function sign(payload: SigningPayload, privateKeyBase64: string): string {
  return edSign(null, canonical(payload), parsePrivateKey(privateKeyBase64)).toString("base64");
}

/** True only for an untampered payload signed by the key behind `publicKeyPem` (10.6). Never throws. */
export function verify(payload: SigningPayload, signature: string, publicKeyPem: string): boolean {
  try {
    return edVerify(
      null,
      canonical(payload),
      createPublicKey(publicKeyPem),
      Buffer.from(signature, "base64"),
    );
  } catch {
    return false;
  }
}

/** Full fingerprint of the Ed25519 public key's canonical SPKI bytes. */
export function signingKeyId(publicKeyPem: string): string {
  const key = createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Expected Ed25519 public key");
  return createHash("sha256")
    .update(key.export({ type: "spki", format: "der" }))
    .digest("hex");
}
function versionedCanonical(p: SigningPayload, keyId: string): Buffer {
  return Buffer.from(
    JSON.stringify([
      "OfferTrust:signature:v2",
      keyId,
      p.offerCode,
      p.letterHash,
      p.organizationId,
      p.issueDate,
    ]),
  );
}
export function signVersioned(payload: SigningPayload, privateKey: string, keyId: string): string {
  if (signingKeyId(getPublicKeyPem(privateKey)) !== keyId)
    throw new Error("Signing key ID mismatch");
  return edSign(null, versionedCanonical(payload, keyId), parsePrivateKey(privateKey)).toString(
    "base64",
  );
}
export function verifyVersioned(
  payload: SigningPayload,
  signature: string,
  publicKeyPem: string,
  keyId: string,
): boolean {
  try {
    return (
      signingKeyId(publicKeyPem) === keyId &&
      edVerify(
        null,
        versionedCanonical(payload, keyId),
        createPublicKey(publicKeyPem),
        Buffer.from(signature, "base64"),
      )
    );
  } catch {
    return false;
  }
}
