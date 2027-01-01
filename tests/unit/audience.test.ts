import { expect, test } from "vitest";
import type { EditedIdea } from "../../shared/edits.ts";
import type { Price } from "../../shared/money.ts";
import { answersFor, effectOf, explicit } from "../../web/owner/Audience.tsx";
import type { OwnLink } from "../../web/owner/Links.tsx";
import type { OwnWish } from "../../web/owner/ListPage.tsx";

const euro = (amount: number): Price => ({ amountMinor: amount * 100, currency: "EUR" });
const shop = (id: string | null) => ({ id, url: `https://${id}.example`, price: null });

const wish = {
  kind: "any_one",
  title: "One space puzzle",
  terms: [],
  options: [
    { id: "moon", label: "Moon", price: euro(12), offers: [shop("a"), shop("b")] },
    { id: "mars", label: "Mars", price: euro(15), offers: [] },
  ],
} as unknown as OwnWish;
const [moon, mars] = (wish as unknown as EditedIdea).options as [
  EditedIdea["options"][0],
  EditedIdea["options"][0],
];
const saturn = { id: null, label: "Saturn", price: euro(18), offers: [] };
const edited = { ...wish, options: [moon, mars, saturn] } as unknown as EditedIdea;

const link = (id: string, cap: Price | null = null) => ({ id, label: id, cap }) as OwnLink;
/** Grandma sees Moon in the first of its shops. Neighbours don't see the idea. */
const about = {
  wish,
  edited,
  links: [link("grandma"), link("neighbours")],
  showing: [{ id: "grandma", selection: ["wish", "moon", "a"] }],
  choices: {},
} as unknown as Parameters<typeof answersFor>[0];

test("what is new appears where the idea is shown, and what was left out stays left out", () => {
  expect(answersFor(about)).toEqual([
    { shareId: "grandma", shown: true, added: [{ option: 2, offer: null }] },
  ]);
});

test("a link that was switched off gets nothing new, and one that was switched on gets it all", () => {
  expect(answersFor({ ...about, choices: { grandma: false, neighbours: true } })).toEqual([
    { shareId: "grandma", shown: false, added: [] },
    { shareId: "neighbours", shown: true, added: [] },
  ]);
  // Off and on again: nobody means only a part by that.
  expect(answersFor({ ...about, choices: { grandma: true } })).toEqual([
    {
      shareId: "grandma",
      shown: true,
      added: [
        { option: 0, offer: 1 },
        { option: 1, offer: null },
        { option: 2, offer: null },
      ],
    },
  ]);
});

test("nothing above the highest price of a link is added to it", () => {
  const links = [link("grandma", euro(16))];
  expect(answersFor({ ...about, links })).toEqual([{ shareId: "grandma", shown: true, added: [] }]);
});

test("a new idea only tells the server what was switched", () => {
  const idea = { ...about, wish: null };
  expect(answersFor(idea)).toEqual([]);
  expect(explicit(idea)).toEqual([]);
  expect(explicit({ ...idea, choices: { neighbours: false, gone: true } })).toEqual([
    { shareId: "neighbours", shown: false },
  ]);
});

test("the form says what a change means for people who may have chosen the idea", () => {
  const effect = (change: Partial<EditedIdea>) =>
    effectOf({ ...about, edited: { ...edited, ...change } });
  expect(effect({})).toBe(null);
  expect(effect({ title: "Any space puzzle" })).toBe("changed");
  expect(effect({ kind: "contribution", title: "Any space puzzle" })).toBe("new");
  // Neighbours can't have chosen it, so there is nobody to tell.
  expect(effectOf({ ...about, showing: [], edited: { ...edited, title: "Other" } })).toBe(null);
  expect(effectOf({ ...about, edited: null })).toBe(null);
  expect(effectOf({ ...about, wish: null })).toBe(null);
});
