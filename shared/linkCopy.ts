import { base64url, compactDecrypt, CompactEncrypt, errors } from "jose";

/**
 * Checking a link only needs the digest of its secret, which cannot be turned back into a link.
 * This encrypted copy exists so that organisers can copy a link again later.
 */

/** The first key encrypts. The others only decrypt, for copies made before a key was rotated. */
export type LinkKeys = { id: string; secret: string }[];

/** Ties a copy to one version of one link, so it is worthless anywhere else. */
export type LinkVersion = { publicId: string; version: number };

const nameOf = ({ publicId, version }: LinkVersion) => `${publicId}:${version}`;

export function encryptSecret(keys: LinkKeys, link: LinkVersion, secret: string): Promise<string> {
  const [key] = keys;
  if (!key) throw new Error("No key for link copies");
  return new CompactEncrypt(new TextEncoder().encode(secret))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", kid: key.id, link: nameOf(link) })
    .encrypt(base64url.decode(key.secret));
}

/** Null if the copy cannot be read, such as after its key was retired. */
export async function decryptSecret(
  keys: LinkKeys,
  link: LinkVersion,
  copy: string,
): Promise<string | null> {
  try {
    const { plaintext, protectedHeader } = await compactDecrypt(
      copy,
      ({ kid }) => {
        const key = keys.find(({ id }) => id === kid);
        if (!key) throw new errors.JWEDecryptionFailed();
        return base64url.decode(key.secret);
      },
      { keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"] },
    );
    return protectedHeader.link === nameOf(link) ? new TextDecoder().decode(plaintext) : null;
  } catch (error) {
    if (error instanceof errors.JOSEError) return null;
    throw error;
  }
}
