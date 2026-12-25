import { expect, test } from "vitest";
import { currenciesOf, type Filter, type Idea, matches, sorted } from "../../shared/browse.ts";
import type { Currency } from "../../shared/money.ts";

const price = (amount: number, currency: Currency = "EUR") => ({
  amountMinor: amount * 100,
  currency,
});
const idea = (title: string, rest: Partial<Idea> = {}): Idea => ({
  title,
  note: null,
  mostWanted: false,
  options: [],
  ...rest,
});
const option = (label: string, amount: Idea["options"][number]["price"] = null) => ({
  label,
  price: amount,
  offers: [],
});

const puzzle = idea("Space puzzle", {
  note: "Any of these\nwould do",
  options: [
    { ...option("Moon", price(12)), offers: [{ url: "https://www.toys.example/moon", price: price(11) }] },
    option("Galaxy", price(28)),
  ],
  tags: ["Rainy days"],
  addedAt: 1,
});
const lamp = idea("Lampe fürs Büro", { options: [option("", price(60, "RON"))], addedAt: 3 });
const ball = idea("Ball", { mostWanted: true, options: [option("", price(20))], addedAt: 2 });
const kite = idea("Kite", { terms: [{ name: "must", text: "With a tail" }], addedAt: 4 });
const all = [puzzle, lamp, ball, kite];

const found = (filter: Partial<Filter>) =>
  all.filter((one) => matches(one, { text: "", tag: null, upTo: null, ...filter }));

test.each([
  ["space", [puzzle]],
  ["  PUZZLE   space ", [puzzle]],
  ["would galaxy", [puzzle]],
  ["toys.example", [puzzle]],
  ["rainy", [puzzle]],
  ["buro", [lamp]],
  ["BÜRO lampe", [lamp]],
  ["tail kite", [kite]],
  ["space ball", []],
  // The address behind a shop's name is not something people read.
  ["https", []],
  ["", all],
])("searching for %j", (text, expected) => {
  expect(found({ text })).toEqual(expected);
});

test("a search finds ß when ss is typed, and the other way round", () => {
  const street = idea("Straßenkreide");
  for (const text of ["strassen", "STRASSEN", "straße"]) {
    expect(matches(street, { text, tag: null, upTo: null })).toBe(true);
  }
});

test("filters by tag and by the lowest price in one currency", () => {
  expect(found({ tag: "rainy DAYS" })).toEqual([puzzle]);
  expect(found({ tag: "rainy" })).toEqual([]);
  expect(found({ upTo: price(11) })).toEqual([puzzle]);
  expect(found({ upTo: price(10) })).toEqual([]);
  // Neither the lamp in lei nor the kite without a price is known to fit.
  expect(found({ upTo: price(1000) })).toEqual([puzzle, ball]);
  expect(found({ upTo: price(60, "RON") })).toEqual([lamp]);
  expect(found({ upTo: price(20), text: "ball" })).toEqual([ball]);
});

test("sorting keeps the order of the list where nothing else decides", () => {
  expect(sorted(all, "list", "EUR")).toEqual(all);
  expect(sorted(all, "wanted", "EUR")).toEqual([ball, puzzle, lamp, kite]);
  expect(sorted(all, "newest", "EUR")).toEqual([kite, lamp, ball, puzzle]);
  expect(sorted(all, "price", "EUR")).toEqual([puzzle, ball, lamp, kite]);
  expect(sorted(all, "price", "RON")).toEqual([lamp, puzzle, ball, kite]);
  expect(all[0]).toBe(puzzle);
});

test("the most common currency comes first", () => {
  expect(currenciesOf(all)).toEqual(["EUR", "RON"]);
  expect(currenciesOf([lamp])).toEqual(["RON"]);
  expect(currenciesOf([kite])).toEqual([]);
});
