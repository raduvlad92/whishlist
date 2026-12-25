import type { AuthConfig } from "convex/server";

export const TEST_ISSUER = "https://test-issuer.invalid";
export const TEST_AUDIENCE = "wishlist-test";

/**
 * Who may sign in as an owner.
 *
 * The test issuer lets checks act as any owner without Clerk, so it must never work in
 * production. Its variable is read only in environments explicitly named local or test.
 * Anything else, including a missing or misspelled name, accepts Clerk alone.
 *
 * Convex rejects a deploy that reads an unset variable, so read each one only where it is needed.
 */
export function authProviders(env: Record<string, string | undefined>): AuthConfig["providers"] {
  const clerk = () => ({ domain: required(env, "CLERK_JWT_ISSUER_DOMAIN"), applicationID: "convex" });
  const testIssuer = () => ({
    type: "customJwt" as const,
    issuer: TEST_ISSUER,
    applicationID: TEST_AUDIENCE,
    algorithm: "ES256" as const,
    jwks: `data:application/json;base64,${btoa(required(env, "TEST_AUTH_JWKS"))}`,
  });
  switch (env.APP_ENV) {
    case "local":
      return [testIssuer()];
    case "test":
      return [clerk(), testIssuer()];
    default:
      return [clerk()];
  }
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
