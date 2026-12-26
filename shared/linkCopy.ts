import { seal, type SealingKeys, unseal } from "./sealing.ts";

/**
 * Checking a link only needs the digest of its secret, which cannot be turned back into a link.
 * This encrypted copy exists so that organisers can copy a link again later.
 */

export type LinkKeys = SealingKeys;

/** Ties a copy to one version of one link, so it is worthless anywhere else. */
export type LinkVersion = { publicId: string; version: number };

const nameOf = ({ publicId, version }: LinkVersion) => `${publicId}:${version}`;

export const encryptSecret = (keys: LinkKeys, link: LinkVersion, secret: string) =>
  seal(keys, nameOf(link), secret);

/** Null if the copy cannot be read, such as after its key was retired. */
export const decryptSecret = (keys: LinkKeys, link: LinkVersion, copy: string) =>
  unseal(keys, nameOf(link), copy);
