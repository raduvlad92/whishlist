import { importJWK, type JWK, SignJWT } from "jose";
import { TEST_AUDIENCE, TEST_ISSUER } from "../shared/authProviders.ts";

/** Signs someone in without Clerk. Only a backend named local or test accepts this issuer. */
export async function signOwnerToken(privateJwk: JWK, subject: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: privateJwk.kid, typ: "JWT" })
    .setIssuer(TEST_ISSUER)
    .setAudience(TEST_AUDIENCE)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(await importJWK(privateJwk, "ES256"));
}
