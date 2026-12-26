import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { isFresh } from "../../shared/freshSignIn.ts";

const maria = { issuer: "https://clerk.example", subject: "maria" };
const pair = await generateKeyPair("RS256", { extractable: true });
const other = await generateKeyPair("RS256", { extractable: true });
const keys = { keys: [{ ...(await exportJWK(pair.publicKey)), kid: "one", alg: "RS256" }] };

/** What Clerk would sign for Maria now. */
const sign = (
  claims: Record<string, unknown>,
  { issuer, subject } = maria,
  key = pair.privateKey,
) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "one" })
    .setIssuer(issuer)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test.each([
  [[0, -1], true],
  [[10, -1], true],
  [[11, -1], false],
  // It counts what everyone has. A second factor alone proves less.
  [[99, 0], false],
  [[-1, -1], false],
  [["0", -1], false],
  [[], false],
  [undefined, false],
  [{ 0: 0 }, false],
])("a sign-in with the ages %j is recent: %s", async (fva, expected) => {
  expect(await isFresh(await sign(fva === undefined ? {} : { fva }), maria, keys)).toBe(expected);
});

test("a token gets older too", async () => {
  const token = await sign({ fva: [8, -1] });
  vi.advanceTimersByTime(2 * 60_000);
  expect(await isFresh(token, maria, keys)).toBe(true);
  vi.advanceTimersByTime(60_000);
  expect(await isFresh(token, maria, keys)).toBe(false);
});

test("only a valid token of the same person counts", async () => {
  const claims = { fva: [0, -1] };
  const wrong = [
    await sign(claims, { ...maria, subject: "leo" }),
    await sign(claims, { ...maria, issuer: "https://other.example" }),
    await sign(claims, maria, other.privateKey),
    "",
    "not.a.token",
  ];
  for (const token of wrong) expect(await isFresh(token, maria, keys)).toBe(false);
  const token = await sign(claims);
  vi.advanceTimersByTime(61 * 60_000);
  expect(await isFresh(token, maria, keys)).toBe(false);
});
