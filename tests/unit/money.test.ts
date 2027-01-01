import { expect, test } from "vitest";
import { LANGUAGES } from "../../shared/languages.ts";
import { amountText, formatPrice, parseAmount } from "../../shared/money.ts";

const plain = (text: string) => text.replaceAll(/\s/g, " ");

test.each([
  ["en", "€15", "€12.50"],
  ["de", "15 €", "12,50 €"],
  ["es", "15 €", "12,50 €"],
  ["fr", "15 €", "12,50 €"],
  ["it", "15 €", "12,50 €"],
  ["nl", "€ 15", "€ 12,50"],
  ["ro", "15 EUR", "12,50 EUR"],
])("shows amounts in %s, and leaves out zeros that say nothing", (locale, whole, broken) => {
  const shown = (amountMinor: number) => plain(formatPrice({ amountMinor, currency: "EUR" }, locale));
  expect(shown(1500)).toBe(whole);
  expect(shown(1250)).toBe(broken);
});

test.each([
  ["12", 1200],
  ["12.5", 1250],
  [" 12,50 ", 1250],
  ["0.05", 5],
  ["€12", 1200],
  ["12,50 €", 1250],
  ["12 EUR", 1200],
  ["RON 45", 4500],
  ["45 lei", 4500],
  ["12,-", 1200],
])("reads %j as an amount", (text, amountMinor) => {
  expect(parseAmount(text)).toBe(amountMinor);
  for (const language of LANGUAGES) {
    expect(parseAmount(amountText({ amountMinor, currency: "EUR" }, language))).toBe(amountMinor);
  }
});

test("a form shows amounts the way people write them", () => {
  const amounts = [1200, 1250, 123456789].map((amountMinor) => ({ amountMinor, currency: "RON" }) as const);
  expect(amounts.map((price) => amountText(price, "en"))).toEqual(["12", "12.50", "1234567.89"]);
  for (const language of LANGUAGES.filter((one) => one !== "en")) {
    expect(amounts.map((price) => amountText(price, language))).toEqual(["12", "12,50", "1234567,89"]);
  }
});

test.each(["", "0", "-5", "1.200", "1,200.00", "12.505", "€", "12 apples", "twelve", "12345678"])(
  "asks again instead of guessing what %j means",
  (text) => expect(parseAmount(text)).toBeNull(),
);
