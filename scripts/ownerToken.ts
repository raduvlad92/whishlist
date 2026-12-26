import { importJWK, type JWK, SignJWT } from "jose";
import { TEST_AUDIENCE, TEST_ISSUER } from "../shared/authProviders.ts";

/**
 * Signs someone in without Clerk. Only a backend named local or test accepts this issuer. Like
 * Clerk's tokens, it says how many minutes ago they proved who they are.
 */
export async function signOwnerToken(
  privateJwk: JWK,
  subject: string,
  minutesAgo = 0,
): Promise<string> {
  return new SignJWT({ fva: [minutesAgo, -1] })
    .setProtectedHeader({ alg: "ES256", kid: privateJwk.kid, typ: "JWT" })
    .setIssuer(TEST_ISSUER)
    .setAudience(TEST_AUDIENCE)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(await importJWK(privateJwk, "ES256"));
}
