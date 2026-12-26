import { base64url, compactDecrypt, CompactEncrypt, errors } from "jose";
import { toBase64Url } from "./crypto.ts";

/** Encrypts the few things that we have to read again later, such as an email address. */

/** The first key encrypts. The others only decrypt, for what was sealed before a key was rotated. */
export type SealingKeys = { id: string; secret: string }[];

function currentKey([key]: SealingKeys) {
  if (!key) throw new Error("No key to seal with");
  return key;
}

/**
 * `purpose` says what the text belongs to, so that it is worthless anywhere else. Not in a
 * mutation: this needs randomness that is not seeded.
 */
export function seal(keys: SealingKeys, purpose: string, text: string): Promise<string> {
  const { id: kid, secret } = currentKey(keys);
  return new CompactEncrypt(new TextEncoder().encode(text))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", kid, link: purpose })
    .encrypt(base64url.decode(secret));
}

/** Null if it cannot be read, such as after its key was retired. */
export async function unseal(
  keys: SealingKeys,
  purpose: string,
  sealed: string,
): Promise<string | null> {
  try {
    const { plaintext, protectedHeader } = await compactDecrypt(
      sealed,
      ({ kid }) => {
        const key = keys.find(({ id }) => id === kid);
        if (!key) throw new errors.JWEDecryptionFailed();
        return base64url.decode(key.secret);
      },
      { keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] },
    );
    // Links came first, which is why it is called that. All that was ever sealed relies on it.
    return protectedHeader.link === purpose ? new TextDecoder().decode(plaintext) : null;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}

/** 256 bits that only we can work out, and that are always the same for the same text. */
export async function derive(keys: SealingKeys, text: string): Promise<string> {
  const hash = { name: "HMAC", hash: "SHA-256" };
  const secret = new Uint8Array(base64url.decode(currentKey(keys).secret));
  const key = await crypto.subtle.importKey("raw", secret, hash, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return toBase64Url(new Uint8Array(signature));
}
