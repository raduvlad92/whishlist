import { expect, test } from "vitest";
import { authProviders, TEST_ISSUER } from "../../shared/authProviders.ts";

const everything = {
  CLERK_JWT_ISSUER_DOMAIN: "https://clerk.example",
  TEST_AUTH_JWKS: '{"keys":[]}',
};
const acceptsTestIssuer = (env: Record<string, string | undefined>) =>
  JSON.stringify(authProviders(env)).includes(TEST_ISSUER);

test.each(["production", "Test", "", undefined])(
  "ignores the test issuer when the environment is %j, even if its keys are present",
  (APP_ENV) => {
    expect(acceptsTestIssuer({ ...everything, APP_ENV })).toBe(false);
  },
);

test.each(["local", "test"])("accepts the test issuer when the environment is %s", (APP_ENV) => {
  expect(acceptsTestIssuer({ ...everything, APP_ENV })).toBe(true);
});

test("refuses to start in production without Clerk", () => {
  expect(() => authProviders({ APP_ENV: "production" })).toThrow("CLERK_JWT_ISSUER_DOMAIN");
});
