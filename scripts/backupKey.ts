import { exportJWK, generateKeyPair, type JWK } from "jose";

/** Convex only gets the public half, so it can write backups but never read them. */

/** Where the other half is. */
export const KEY_FILE = ".local/backup-key.json";

export async function createBackupKey(): Promise<JWK> {
  const { privateKey } = await generateKeyPair("ECDH-ES", { extractable: true });
  return exportJWK(privateKey);
}

export function publicHalf(key: JWK): JWK {
  const { d: _, ...rest } = key;
  return rest;
}
