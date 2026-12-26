import { createLocalJWKSet, errors, type JSONWebKeySet, jwtVerify } from "jose";

/** What can't be undone needs a sign-in from no longer ago than this. */
export const FRESH_MINUTES = 10;

/**
 * Whether a sign-in token proves that this person confirmed who they are just now. Convex checks
 * tokens itself, but leaves out the one claim that says so.
 *
 * Clerk puts `fva` into every token: how many minutes before it was issued they last used their
 * first and their second factor. -1 stands for never.
 */
export async function isFresh(
  token: string,
  { issuer, subject }: { issuer: string; subject: string },
  keys: JSONWebKeySet,
): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, createLocalJWKSet(keys), { issuer, subject });
    const [minutes] = Array.isArray(payload.fva) ? (payload.fva as unknown[]) : [];
    if (typeof minutes !== "number" || minutes < 0 || !payload.iat) return false;
    // Whole minutes, as Clerk counts them.
    return minutes + Math.floor((Date.now() / 1000 - payload.iat) / 60) <= FRESH_MINUTES;
  } catch (error) {
    if (error instanceof errors.JOSEError) return false;
    throw error;
  }
}
