import { expect, test } from "vitest";
import { optionExcess, withinCap } from "../../shared/caps.ts";
import type { Currency } from "../../shared/money.ts";
import { selectedWishes } from "../../shared/selection.ts";

const price = (amount: number, currency: Currency = "EUR") => ({
  amountMinor: amount * 100,
  currency,
});
type Amount = ReturnType<typeof price> | null;
const option = (amount: Amount, ...offers: Amount[]) => ({
  id: "option",
  price: amount,
  offers: offers.map((offer, index) => ({ id: `shop ${index + 1}`, price: offer })),
});
const cap = price(15);
/** The shops that are left, or null if the whole option goes. */
const shops = (one: ReturnType<typeof option>) =>
  withinCap("exact", one, cap)?.offers.map(({ id }) => id) ?? null;

test("an option needs a price that is not above the cap", () => {
  expect(shops(option(price(15)))).toEqual([]);
  expect(shops(option(price(15.01)))).toBeNull();
  expect(shops(option(null))).toBeNull();
  // Nobody can say whether 60 lei are more than 15 euros without guessing.
  expect(shops(option(price(5, "RON")))).toBeNull();
});

test("an option that is sold somewhere needs one shop that fits", () => {
  expect(shops(option(price(20), price(14), price(16), null))).toEqual(["shop 1"]);
  expect(shops(option(price(12), null, price(16)))).toEqual(["shop 1"]);
  expect(shops(option(null, null, price(15)))).toEqual(["shop 2"]);
  // What the organiser guessed does not help if every shop is known to charge more.
  expect(shops(option(price(12), price(16)))).toBeNull();
});

test("a price above the cap goes, even if the option stays", () => {
  expect(withinCap("exact", option(price(20), price(14)), cap)).toMatchObject({ price: null });
  expect(withinCap("exact", option(price(12), price(14)), cap)).toMatchObject({ price: price(12) });
});

test("the budget of a surprise counts, but the target of a contribution does not", () => {
  expect(withinCap("surprise", option(price(20)), cap)).toBeNull();
  expect(withinCap("surprise", option(price(10)), cap)).not.toBeNull();
  const fund = option(price(120));
  expect(withinCap("contribution", fund, cap)).toBe(fund);
});

test("says why something was left out", () => {
  const reason = (one: ReturnType<typeof option>) => optionExcess("exact", one, cap);
  expect(reason(option(price(15)))).toBeNull();
  expect(reason(option(price(16)))).toBe("over");
  expect(reason(option(null))).toBe("unpriced");
  expect(reason(option(price(5, "RON")))).toBe("other_currency");
  expect(reason(option(null, null, price(5, "RON"), price(16)))).toBe("over");
  expect(optionExcess("exact", option(null), null)).toBeNull();
});

test("a preview shows what was ticked and is within the cap", () => {
  const wishes = [
    { kind: "any_one" as const, options: [option(price(12), null, price(16))] },
    { kind: "exact" as const, options: [option(price(28))] },
  ];
  const everything = ["option", "shop 1", "shop 2"];
  expect(selectedWishes(wishes, everything, null)).toEqual(wishes);
  expect(selectedWishes(wishes, everything, cap)).toEqual([
    { kind: "any_one", options: [option(price(12), null)] },
  ]);
  // Without its only cheap shop, only the price of the option itself is left to compare.
  expect(selectedWishes(wishes, ["option", "shop 2"], cap)).toEqual([]);
});
