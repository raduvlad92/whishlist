import { expect, test } from "vitest";
import { type Letter, writeLetter } from "../../convex/mail/letters.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { LANGUAGES } from "../../shared/languages.ts";
import {
  maskAddress,
  newReference,
  readGiftAddress,
  readReference,
  showReference,
  writeGiftAddress,
} from "../../shared/mail.ts";
import { derive } from "../../shared/sealing.ts";

test("a reference can be copied by hand", () => {
  for (let i = 0; i < 50; i++) {
    const reference = newReference();
    expect(readReference(showReference(reference))).toBe(reference);
  }
  expect(showReference("K7Q42XMN")).toBe("K7Q4-2XMN");
  expect(readReference(" k7q4 2xmn ")).toBe("K7Q42XMN");
  // We never use the letters that look like these digits.
  expect(readReference("oil0-0111")).toBe("01100111");
  for (const nothing of ["", "K7Q4", "K7Q4-2XMNN", "K7Q4-2XMU", "maria@example.com"]) {
    expect(readReference(nothing)).toBeNull();
  }
});

test("the address of a gift has a secret, a reference or both", () => {
  const secret = randomSecret();
  const reference = "K7Q42XMN";
  for (const address of [
    { secret, reference },
    { secret, reference: null },
    { secret: null, reference },
    { secret: null, reference: null },
  ]) {
    expect(readGiftAddress(writeGiftAddress(address))).toEqual(address);
  }
  // Something is missing, and whoever opens it has to be told that.
  expect(readGiftAddress("abc")).toEqual({ secret: "abc", reference: null });
  expect(readGiftAddress(`${secret}.K7Q`)).toEqual({ secret, reference: null });
});

test("an address is only shown to those who know it", () => {
  expect(maskAddress("maria.rossi@example.com")).toBe("m…@example.com");
  expect(maskAddress("m@example.com")).toBe("m…@example.com");
});

test("what we work out from a key depends on the key and on every letter", async () => {
  const keys = [{ id: "a", secret: randomSecret() }];
  const value = await derive(keys, "mail-link:1");
  expect(value).toMatch(/^[\w-]{43}$/);
  expect(await derive([...keys, { id: "b", secret: randomSecret() }], "mail-link:1")).toBe(value);
  expect(await derive(keys, "mail-link:2")).not.toBe(value);
  expect(await derive([{ id: "a", secret: randomSecret() }], "mail-link:1")).not.toBe(value);
});

const letter: Letter = {
  kind: "link",
  language: "en",
  reference: "K7Q42XMN",
  secret: "s".repeat(43),
  chosenAt: Date.parse("2027-03-01T23:30:00Z"),
};
const APP = "https://wishlist.example";

test.each(LANGUAGES)("an email in %s has both links, as text and as a page", (language) => {
  for (const kind of ["link", "reminder"] as const) {
    const { subject, text, html } = writeLetter(APP, { ...letter, language, kind });
    for (const part of [text, html]) {
      expect(part).toContain(`${APP}/my-gifts#${letter.secret}.K7Q4-2XMN`);
      expect(part).toMatch(new RegExp(`${APP}/my-gifts#K7Q4-2XMN\\b`));
      expect(part).toMatch(/\b2\.? (?:de )?\S+ (?:de )?2027/);
      expect(part).not.toMatch(/undefined|null|\[object/);
    }
    expect(subject.length).toBeLessThan(60);
    expect(html).toContain(`<html lang="${language}">`);
    // Nothing is loaded from anywhere, so nobody learns whether and when it was opened.
    expect(html).not.toMatch(/<img|<link|<script|url\(|@import/);
  }
});

test("each language has words of its own", () => {
  const subjects = LANGUAGES.flatMap((language) =>
    (["link", "reminder"] as const).map(
      (kind) => writeLetter(APP, { ...letter, language, kind }).subject,
    ),
  );
  expect(new Set(subjects).size).toBe(LANGUAGES.length * 2);
});
