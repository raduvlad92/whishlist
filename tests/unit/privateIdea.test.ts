import { expect, test } from "vitest";
import type { Id } from "../../convex/_generated/dataModel.js";
import {
  copyable,
  named,
  type PrivateFields,
  privateFieldsOf,
  privateWithProduct,
  type PrivateIdea,
  readPrivateFields,
} from "../../web/owner/privateIdea.ts";
import { fieldsFrom, readFields } from "../../web/owner/wishForm.ts";

const LINK = "https://shop.example.com/p/silver-ring-82736455";
const idea = (rest: Partial<PrivateIdea>) =>
  ({ title: "", url: "", note: null, details: "", price: null, tags: [], ...rest }) as PrivateIdea;

test.each([
  ["its own name", { title: "Ring", url: LINK, note: "Blue\nbox" }, "Ring", "Blue\nbox"],
  ["the name in its link", { url: LINK, note: "Blue\nbox" }, "Silver ring", "Blue\nbox"],
  ["the shop", { url: "https://www.example.com/82736455" }, "example.com", null],
  ["the start of its note", { note: "Blue box\n\nFrom the market" }, "Blue box", "From the market"],
  ["its whole note", { note: "Blue box" }, "Blue box", null],
])("an idea is called by %s", (_, fields, name, text) => {
  expect(named(idea(fields))).toEqual({ name, text });
});

test("a long note is quoted in the heading and stays complete below it", () => {
  const note = "She said ".repeat(30).trim();
  const { name, text } = named(idea({ note }));
  expect(name.length).toBeLessThanOrEqual(81);
  expect(name).toMatch(/^She said .*…$/);
  expect(text).toBe(note);
});

test("a note never becomes the name of a copy", () => {
  expect(copyable(idea({ note: "Do not tell Tom" })).title).toBe("");
  expect(copyable(idea({ note: "Do not tell Tom", url: LINK })).title).toBe("Silver ring");
});

test("a copy has room for nothing but what guests may know", () => {
  const all = idea({
    title: "Ring",
    details: "Size 54",
    url: LINK,
    price: { amountMinor: 8_050, currency: "RON" },
    picture: { id: "1" as Id<"pictures">, width: 960, height: 720 },
    note: "Do not tell Tom",
    tags: ["Secret"],
    date: "2027-05-02",
  });
  expect(Object.keys(copyable(all)).sort()).toEqual([
    "details",
    "picture",
    "price",
    "title",
    "url",
  ]);
  const { wish } = readFields(fieldsFrom(copyable(all), "EUR"));
  expect(wish).toEqual({
    kind: "exact",
    copies: 1,
    title: "Ring",
    note: null,
    mostWanted: false,
    terms: [],
    tags: [],
    options: [
      {
        id: null,
        label: "Size 54",
        price: { amountMinor: 8_050, currency: "RON" },
        offers: [{ id: null, url: LINK, price: null }],
      },
    ],
  });
});

test("the form reads back what it was given", () => {
  const { id: _id, ...saved } = {
    id: "1",
    profileName: "Anna",
    title: "Ring",
    details: "Size 54",
    price: { amountMinor: 8_050, currency: "RON" as const },
    url: LINK,
    note: "Blue",
    date: "2027-05-02",
    tags: ["Secret", "Spring"],
  };
  const { idea: input, errors } = readPrivateFields(privateFieldsOf(idea(saved), "EUR"));
  expect(input).toEqual(saved);
  expect(Object.values(errors).filter(Boolean)).toEqual([]);
});

const empty = privateFieldsOf(null, "EUR");
const wrong: [keyof ReturnType<typeof readPrivateFields>["errors"], Partial<PrivateFields>][] = [
  ["profileName", { title: "Ring" }],
  ["title", { profileName: "Anna", details: "Size 54" }],
  ["url", { profileName: "Anna", url: "two words" }],
  ["amount", { profileName: "Anna", title: "Ring", amount: "about 50" }],
  ["tags", { profileName: "Anna", title: "Ring", tags: "x".repeat(31) }],
];
test.each(wrong)("a problem with %s is reported there", (field, fields) => {
  const { idea: input, errors } = readPrivateFields({ ...empty, ...fields });
  expect(input).toBeNull();
  const reported = Object.entries(errors).filter(([, problem]) => problem);
  expect(reported.map(([name]) => name)).toEqual([field]);
});

/** However the language of this machine writes it. */
const AMOUNT = expect.stringMatching(/^12[.,]99$/);

test("what a shop's page says goes where nothing was typed yet", () => {
  const price = { amountMinor: 1_299, currency: "USD" as const };
  const product = { title: "Ring", about: "It is silver.", price };
  const empty = { ...privateFieldsOf(null, "EUR"), url: LINK };
  expect(privateWithProduct(empty, LINK, product)).toMatchObject({
    title: "Ring",
    note: "It is silver.",
    amount: AMOUNT,
    currency: "USD",
  });
  const typed = { ...empty, title: "For Mum", note: "Blue box", amount: "20" };
  expect(privateWithProduct(typed, LINK, product)).toEqual(typed);
  const moved = { ...empty, url: "https://www.example.com/1" };
  expect(privateWithProduct(moved, LINK, product)).toBe(moved);
});
