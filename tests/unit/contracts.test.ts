import { expect, test } from "vitest";
import { changeRequest, nameRequest, reserveRequest } from "../../shared/contracts.ts";

const reservation = {
  publicId: "abcdefgh12345678",
  wishId: "k57d2x",
  optionId: "k57d2y",
  view: "x".repeat(43),
  requestKey: "0b9d6a3e-6d2f-4a70-9a1f-3c1f0a5b7c11",
};

test("what a page sends back is accepted", () => {
  expect(reserveRequest.safeParse(reservation).success).toBe(true);
});

test("nothing that we could not have given out gets as far as Convex", () => {
  // The last one is half a character. Storing it fails, which would look like our own mistake.
  for (const value of [
    "",
    "with space",
    "x".repeat(65),
    "<b>",
    "k57d2x\n",
    "a".repeat(20) + "\ud83d",
  ]) {
    for (const field of ["wishId", "optionId", "view", "requestKey"]) {
      expect(reserveRequest.safeParse({ ...reservation, [field]: value }).success).toBe(false);
    }
    const change = { action: "release", revision: 1, requestKey: value };
    expect(changeRequest.safeParse(change).success).toBe(false);
  }
});

test("a name can be written in any language, on one line", () => {
  const isName = (name: string) => nameRequest.safeParse({ name }).success;
  for (const name of ["Zoë", "Ștefan", "お母さん", "Leo’s aunt 🎁"])
    expect(isName(name)).toBe(true);
  for (const name of ["two\nlines", "half \ud83d", "\udf81 half", " "])
    expect(isName(name)).toBe(false);
});
