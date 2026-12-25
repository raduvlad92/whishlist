import { expect, test } from "vitest";
import { randomSecret } from "../../shared/crypto.ts";
import { decryptSecret, encryptSecret } from "../../shared/linkCopy.ts";

const current = { id: "new", secret: randomSecret() };
const previous = { id: "old", secret: randomSecret() };
const link = { publicId: "abcdefgh", version: 1 };
const secret = randomSecret();

test("a copy gives the secret back without containing it", async () => {
  const copy = await encryptSecret([current], link, secret);
  expect(copy).not.toContain(secret);
  expect(await decryptSecret([current], link, copy)).toBe(secret);
});

test("a copy only works for the version of the link it was made for", async () => {
  const copy = await encryptSecret([current], link, secret);
  expect(await decryptSecret([current], { ...link, version: 2 }, copy)).toBeNull();
  expect(await decryptSecret([current], { ...link, publicId: "ijklmnop" }, copy)).toBeNull();
});

test("older copies stay readable until their key is retired", async () => {
  const copy = await encryptSecret([previous], link, secret);
  expect(await decryptSecret([current, previous], link, copy)).toBe(secret);
  expect(await decryptSecret([current], link, copy)).toBeNull();
});

test("a copy that was tampered with is refused", async () => {
  const copy = await encryptSecret([current], link, secret);
  const parts = copy.split(".");
  parts[3] = randomSecret();
  expect(await decryptSecret([current], link, parts.join("."))).toBeNull();
  expect(await decryptSecret([current], link, "nonsense")).toBeNull();
});
