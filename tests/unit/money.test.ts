import { expect, test } from "vitest";
import { formatPrice } from "../../shared/money.ts";

const plain = (text: string) => text.replaceAll(/\s/g, " ");

test.each([
  ["en", "€15.00"],
  ["de", "15,00 €"],
  ["it", "15,00 €"],
  ["ro", "15,00 EUR"],
])("shows the same amount in %s", (locale, expected) => {
  expect(plain(formatPrice({ amountMinor: 1500, currency: "EUR" }, locale))).toBe(expected);
});
