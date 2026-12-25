import { expect, test } from "vitest";
import {
  additionExcess,
  additionsFor,
  type EditedIdea,
  isMaterial,
  type SavedIdea,
} from "../../shared/edits.ts";
import type { Price } from "../../shared/money.ts";

const euro = (amount: number): Price => ({ amountMinor: amount * 100, currency: "EUR" });
const shop = (id: string, url = `https://example.com/${id}`) => ({ id, url, price: null });

const saved: SavedIdea = {
  kind: "any_one",
  title: "One space puzzle",
  terms: [],
  options: [
    { id: "moon", label: "Moon", price: euro(12), offers: [shop("a"), shop("b")] },
    { id: "mars", label: "Mars", price: null, offers: [] },
  ],
};
const [moon, mars] = saved.options as [SavedIdea["options"][0], SavedIdea["options"][0]];
/** A link that shows Moon in the first of its shops. */
const some = ["moon", "a"];
const material = (edited: Partial<EditedIdea>, selection = some, before = saved) =>
  isMaterial(before, { ...before, ...edited }, selection);

test("a different gift matters to the links that show it", () => {
  expect(material({ title: "Any space puzzle" })).toBe(true);
  expect(material({ terms: [{ name: "must", text: "100 pieces" }] })).toBe(true);
  expect(material({ options: [{ ...moon, label: "Moon, 100 pieces" }, mars] })).toBe(true);
  const elsewhere = [shop("a", "https://example.com/other"), shop("b")];
  expect(material({ options: [{ ...moon, offers: elsewhere }, mars] })).toBe(true);
});

test("prices, the order, what is new and what is gone do not matter", () => {
  expect(material({})).toBe(false);
  expect(material({ options: [mars, { ...moon, price: euro(14), offers: [shop("a")] }] })).toBe(
    false,
  );
  expect(material({ options: [mars] })).toBe(false);
  const saturn = { id: null, label: "Saturn", price: null, offers: [] };
  const offers = [...moon.offers, { ...shop(""), id: null }];
  expect(material({ options: [{ ...moon, offers }, mars, saturn] })).toBe(false);
});

test("only the budget of a surprise says what to get", () => {
  const before = { ...saved, kind: "surprise" as const, options: [{ ...moon, offers: [] }] };
  const options = [{ ...before.options[0]!, price: euro(20) }];
  expect(material({ options }, ["moon"], before)).toBe(true);
  expect(material({ options }, ["moon"], { ...before, kind: "exact" })).toBe(false);
});

test("a change that a link hides is no news for it", () => {
  expect(material({ options: [moon, { ...mars, label: "Red Mars" }] })).toBe(false);
  const elsewhere = [shop("a"), shop("b", "https://example.com/other")];
  expect(material({ options: [{ ...moon, offers: elsewhere }, mars] })).toBe(false);
  expect(material({ title: "Any space puzzle" }, [])).toBe(false);
});

test("a link can also show new options, and new shops of what it shows", () => {
  const added = { id: null, url: "https://example.com/new", price: euro(20) };
  const edited: EditedIdea = {
    ...saved,
    options: [
      { ...moon, offers: [added, ...moon.offers] },
      { ...mars, offers: [added] },
      { id: null, label: "Saturn", price: euro(20), offers: [] },
    ],
  };
  const additions = additionsFor(saved, edited, some);
  expect(additions).toEqual([
    { option: 0, offer: 0 },
    { option: 2, offer: null },
  ]);
  const reasons = (cap: Price | null) => additions.map((one) => additionExcess(edited, one, cap));
  expect(reasons(null)).toEqual([null, null]);
  expect(reasons(euro(20))).toEqual([null, null]);
  expect(reasons(euro(19))).toEqual(["over", "over"]);
});
