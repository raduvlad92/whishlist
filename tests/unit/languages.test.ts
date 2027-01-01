import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { type Language, LANGUAGES, preferredLanguage } from "../../shared/languages.ts";
import { baseLocale, locales } from "../../web/paraglide/runtime.js";

type Forms = { match: Record<string, string> }[];
type Texts = Record<string, string | Forms>;

const textsIn = (language: Language): Texts => {
  const { $schema: _, ...texts } = JSON.parse(
    readFileSync(new URL(`../../messages/${language}.json`, import.meta.url), "utf8"),
  );
  return texts;
};
const formsOf = (text: string | Forms) => (typeof text === "string" ? { "": text } : text[0]!.match);
const placeholders = (text: string) => [...new Set(text.match(/\{\w+\}/g))].sort();

const english = textsIn("en");
const others = LANGUAGES.filter((language) => language !== "en");

test("the texts are compiled for every language", () => {
  expect(locales).toEqual(LANGUAGES);
  // Whatever is missing would silently appear in this one.
  expect(baseLocale).toBe("en");
});

test.each(others)("%s has every text, with the same values in it", (language) => {
  const texts = textsIn(language);
  expect(Object.keys(texts)).toEqual(Object.keys(english));
  for (const [key, text] of Object.entries(texts)) {
    const expected = placeholders(Object.values(formsOf(english[key]!)).at(-1)!);
    const { "countPlural=one": one, ...rest } = formsOf(text);
    for (const form of Object.values(rest)) expect(placeholders(form), key).toEqual(expected);
    // "The last one" needs no number.
    if (one) expect(expected, key).toEqual(expect.arrayContaining(placeholders(one)));
  }
});

test.each(LANGUAGES)("%s has a form for every number", (language) => {
  const rules = new Intl.PluralRules(language);
  const needed = new Set(Array.from({ length: 1000 }, (_, count) => rules.select(count)));
  for (const [key, text] of Object.entries(textsIn(language))) {
    if (typeof text === "string") continue;
    const forms = Object.keys(text[0]!.match).map((form) => form.replace("countPlural=", ""));
    expect(new Set(forms), key).toEqual(needed);
  }
});

test.each([
  ["de-AT,de;q=0.9,en;q=0.8", "de"],
  ["pl-PL,pl;q=0.9,fr;q=0.8,en;q=0.7", "fr"],
  ["en;q=0.5, nl", "nl"],
  ["es-419", "es"],
  ["RO-ro", "ro"],
  ["pl, it;q=0", null],
  ["*", null],
  ["", null],
  [undefined, null],
])("a browser that says %j gets %j", (header, language) => {
  expect(preferredLanguage(header)).toBe(language);
});
