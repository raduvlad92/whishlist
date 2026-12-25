import { SignJWT } from "jose";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { randomSecret } from "../../shared/crypto.ts";
import { signServiceToken, verifyServiceToken } from "../../shared/serviceToken.ts";

const current = { id: "new", secret: randomSecret() };
const previous = { id: "old", secret: randomSecret() };
const keys = { [current.id]: current.secret, [previous.id]: previous.secret };
const path = "/service/guest/list";
const body = '{"publicId":"abc"}';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("accepts a fresh token for the exact request", async () => {
  expect(await verifyServiceToken(keys, await signServiceToken(current, path, body), path, body)).toBe(true);
});

test("accepts both keys while one is being rotated, then rejects the retired one", async () => {
  const token = await signServiceToken(previous, path, body);
  expect(await verifyServiceToken(keys, token, path, body)).toBe(true);
  expect(await verifyServiceToken({ [current.id]: current.secret }, token, path, body)).toBe(false);
});

test("rejects a token used for another route or body", async () => {
  const token = await signServiceToken(current, path, body);
  expect(await verifyServiceToken(keys, token, "/service/guest/reserve", body)).toBe(false);
  expect(await verifyServiceToken(keys, token, path, '{"publicId":"xyz"}')).toBe(false);
});

test("rejects a token once its minute is over", async () => {
  const token = await signServiceToken(current, path, body);
  vi.advanceTimersByTime(70_000);
  expect(await verifyServiceToken(keys, token, path, body)).toBe(false);
});

test.each([
  ["nothing", ""],
  ["nonsense", "not-a-token"],
  ["an unsigned token", `${btoa('{"alg":"none"}')}.${btoa('{"path":"/service/guest/list"}')}.`],
])("rejects %s", async (_, token) => {
  expect(await verifyServiceToken(keys, token, path, body)).toBe(false);
});

test("rejects a token signed with a key of the caller's own", async () => {
  const forged = await signServiceToken({ id: current.id, secret: randomSecret() }, path, body);
  expect(await verifyServiceToken(keys, forged, path, body)).toBe(false);
});

test("rejects a key ID that is only an inherited property name", async () => {
  const token = await new SignJWT({ path })
    .setProtectedHeader({ alg: "HS256", kid: "toString" })
    .sign(new TextEncoder().encode(randomSecret()));
  expect(await verifyServiceToken(keys, token, path, body)).toBe(false);
});
