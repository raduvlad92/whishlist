import { errors, jwtVerify, SignJWT } from "jose";
import { constantTimeEqual, sha256 } from "./crypto.ts";

/**
 * Proves to Convex that a request came from our Worker. The token names one route and one body
 * and lives for a minute, so a captured token cannot be used for anything else.
 */
const ISSUER = "wishlist-worker";
const AUDIENCE = "wishlist-convex";
const LIFETIME_SECONDS = 60;
const CLOCK_TOLERANCE_SECONDS = 5;

/** Not `Authorization`, which is for the sign-in of an organiser. */
export const SERVICE_TOKEN_HEADER = "X-Service-Token";

export type ServiceKey = { id: string; secret: string };

const encode = (secret: string) => new TextEncoder().encode(secret);

export async function signServiceToken(
  key: ServiceKey,
  path: string,
  body: string,
): Promise<string> {
  return new SignJWT({ path, body: await sha256(body) })
    .setProtectedHeader({ alg: "HS256", kid: key.id })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${LIFETIME_SECONDS}s`)
    .sign(encode(key.secret));
}

/** `keys` maps key IDs to secrets. Two entries can be live at once while a key is rotated. */
export async function verifyServiceToken(
  keys: Record<string, string>,
  token: string,
  path: string,
  body: string,
): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(
      token,
      ({ kid }) => {
        const secret = kid !== undefined && Object.hasOwn(keys, kid) ? keys[kid] : undefined;
        if (!secret) throw new errors.JWSInvalid("Unknown key");
        return encode(secret);
      },
      {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ["HS256"],
        maxTokenAge: LIFETIME_SECONDS,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
      },
    );
    return (
      payload.path === path &&
      typeof payload.body === "string" &&
      constantTimeEqual(payload.body, await sha256(body))
    );
  } catch (error) {
    if (error instanceof errors.JOSEError) return false;
    throw error;
  }
}
