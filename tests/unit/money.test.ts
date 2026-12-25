import { expect, test } from "vitest";
import { amountText, formatPrice, parseAmount } from "../../shared/money.ts";

const plain = (text: string) => text.replaceAll(/\s/g, " ");

test.each([
  ["en", "€15.00"],
  ["de", "15,00 €"],
  ["it", "15,00 €"],
  ["ro", "15,00 EUR"],
])("shows the same amount in %s", (locale, expected) => {
  expect(plain(formatPrice({ amountMinor: 1500, currency: "EUR" }, locale))).toBe(expected);
});

test.each([
  ["12", 1200],
  ["12.5", 1250],
  [" 12,50 ", 1250],
  ["0.05", 5],
])("reads %j as an amount", (text, amountMinor) => {
  expect(parseAmount(text)).toBe(amountMinor);
  expect(parseAmount(amountText({ amountMinor, currency: "EUR" }))).toBe(amountMinor);
});

test.each(["", "0", "-5", "1.200", "1,200.00", "12.505", "€12", "twelve", "12345678"])(
  "asks again instead of guessing what %j means",
  (text) => expect(parseAmount(text)).toBeNull(),
);
