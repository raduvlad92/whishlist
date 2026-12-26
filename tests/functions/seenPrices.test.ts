import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import type { OptionView } from "../../shared/contracts.ts";
import type { Price } from "../../shared/money.ts";
import { SEEN, withSeenPrices } from "../fixtures/leo.ts";
import { editable, type OwnWish, withOwners } from "./owners.ts";

const euros = (amountMinor: number): Price => ({ amountMinor, currency: "EUR" });
const { first: FIRST, second: SECOND } = SEEN;

type Option = OwnWish["options"][number];
type EditedOffer = { id: string | null; url: string; price: Price | null };
const dates = ({ offers }: Pick<OptionView, "offers">) => offers.map(({ seenAt }) => seenAt);

/** Both shops showed what Moon costs. The first one has the usual price. */
async function withMoon() {
  const context = await withOwners(withSeenPrices);
  const moonNow = async () => (await context.puzzle()).options[0]!;
  /** Saves Moon the way the form does, which sends no dates, and says which are left. */
  const editMoon = async (
    change: Partial<Option>,
    changeOffers: (offers: EditedOffer[]) => EditedOffer[] = (offers) => offers,
  ) => {
    await context.editPuzzle((wish) => ({
      options: editable(wish).options.map((option, index) =>
        index === 0 ? { ...option, ...change, offers: changeOffers(option.offers) } : option,
      ),
    }));
    return dates(await moonNow());
  };
  return { ...context, moonNow, editMoon };
}

test("a price keeps the date on which its shop showed it until it changes", async () => {
  const { editMoon } = await withMoon();
  expect(await editMoon({ label: "The Moon" })).toEqual([FIRST, SECOND]);
  expect(await editMoon({}, ([first, second]) => [second!, first!])).toEqual([SECOND, FIRST]);
  // The same price, only written where it applies.
  const own = await editMoon({}, ([second, first]) => [
    second!,
    { ...first!, price: euros(1_200) },
  ]);
  expect(own).toEqual([SECOND, FIRST]);
  expect(await editMoon({ price: euros(1_300) })).toEqual([SECOND, FIRST]);
  const usual = await editMoon({}, ([second, first]) => [second!, { ...first!, price: null }]);
  expect(usual).toEqual([SECOND, undefined]);
  // Nobody saw it again, so typing the old price does not bring its date back.
  expect(await editMoon({ price: euros(1_200) })).toEqual([SECOND, undefined]);
});

test("the usual price takes the dates of all shops without a price of their own with it", async () => {
  const { editMoon } = await withMoon();
  expect(await editMoon({ price: euros(1_250) })).toEqual([undefined, SECOND]);
});

test("a date is about one page, and not about others with the same price", async () => {
  const { editMoon } = await withMoon();
  const added = await editMoon({}, (offers) => [
    ...offers,
    { id: null, url: "https://shop.example.com/moon", price: null },
  ]);
  expect(added).toEqual([FIRST, SECOND, undefined]);
  const moved = await editMoon({}, ([first, ...rest]) => [
    { ...first!, url: "https://www.example.com/puzzles/moon?colour=red" },
    ...rest,
  ]);
  expect(moved).toEqual([undefined, SECOND, undefined]);
});

test("nobody can claim that a shop showed a price", async () => {
  const { owner, puzzle, moonNow, editMoon } = await withMoon();
  await editMoon({ price: euros(1) });
  const wish = await puzzle();
  const [option, ...rest] = editable(wish).options;
  const offers = option!.offers.map((offer) => ({ ...offer, seenAt: FIRST }));
  const args = {
    wishId: wish.id,
    revision: wish.revision,
    wish: { ...editable(wish), options: [{ ...option!, offers }, ...rest] },
  };
  await expect(owner.mutation(api.owner.wishes.update, args)).rejects.toThrow("seenAt");
  expect(dates(await moonNow())).toEqual([undefined, SECOND]);
});

test("guests see the date with the price, and keep it with their gift", async () => {
  const { links, openAs, reserve, view, editMoon } = await withMoon();
  const parent = await openAs(links.class);
  const shown = (await parent.see()).wishes[0]!.options[0]!;
  expect(shown).toMatchObject({ price: euros(1_200), offers: [{ seenAt: FIRST }, {}] });
  expect(dates(shown)).toEqual([FIRST, SECOND]);

  const taken = await reserve(links.class, parent.session, "Moon");
  if (taken.outcome !== "reserved") throw new Error("Could not reserve");
  expect(dates(taken.receipt)).toEqual([FIRST, SECOND]);

  // Above the highest price of the link, a shop goes together with its date.
  await editMoon({ price: euros(9_900) });
  const grandma = await openAs(links.family);
  expect(dates((await grandma.see()).wishes[0]!.options[0]!)).toEqual([undefined, SECOND]);
  const { wishes } = (await view(links.class, parent.session))!;
  expect(wishes[0]!.options[0]).toMatchObject({ price: null, offers: [{ seenAt: SECOND }] });
});

test("a copy of the list and the export have the dates as well", async () => {
  const { owner, listId, puzzle } = await withMoon();
  const copyId = await owner.mutation(api.owner.lists.copy, {
    listId,
    draftKey: "next-year",
    title: "Leo turns nine",
    occasionDate: null,
    wishIds: [(await puzzle()).id],
  });
  const copy = (await owner.query(api.owner.lists.get, { listId: copyId }))!;
  expect(dates(copy.wishes[0]!.options[0]!)).toEqual([FIRST, SECOND]);

  const file = (await owner.query(api.owner.data.list, { listId }))!;
  expect(file.ideas[0]!.options.map(({ shops }) => shops)).toMatchObject([
    [
      { price: null, priceSeenAt: "2026-12-20T10:00:00.000Z" },
      { price: { amount: "11.00" }, priceSeenAt: "2026-12-24T10:00:00.000Z" },
    ],
    [],
    [{ priceSeenAt: null }],
  ]);
});
