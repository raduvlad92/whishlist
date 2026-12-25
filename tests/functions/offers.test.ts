import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import type { ListView } from "../../shared/contracts.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { type OwnWish, plainLink, refused, withOwners } from "./owners.ts";

type Offer = { id: string | null; url: string; price: OwnWish["options"][number]["price"] };

const shop = (url: string): Offer => ({ id: null, url, price: null });

/** The shop links that a link shows, by option. */
const shops = ({ wishes }: ListView) =>
  Object.fromEntries(
    (wishes[0]?.options ?? []).map(({ label, offers }) => [label, offers.map(({ url }) => url)]),
  );

const MOON = ["https://www.example.com/puzzles/moon?colour=blue", "https://toys.example.org/moon"];

async function withOffers() {
  const context = await withOwners();
  const { owner, listId, puzzle, editPuzzle } = context;
  /** Changes the shop links of one option and leaves everything else as it is. */
  const editShops = (label: string, change: (offers: Offer[]) => Offer[]) =>
    editPuzzle(({ options }) => ({
      options: options.map((option) =>
        option.label === label ? { ...option, offers: change(option.offers) } : option,
      ),
    }));
  const optionOf = async (label: string) =>
    (await puzzle()).options.find((option) => option.label === label)!;
  // The newest link comes first.
  const classLink = (await owner.query(api.owner.shares.forList, { listId })).at(-1);
  /** Changes what the class link shows for the puzzle. */
  const approve = async (optionIds: string[], offerIds: string[]) => {
    const { id: wishId, revision } = await puzzle();
    return owner.mutation(api.owner.shares.update, {
      shareId: classLink!.id,
      label: classLink!.label,
      ...plainLink,
      listRevision: 1,
      wishes: [{ wishId, revision, optionIds, offerIds }],
    });
  };
  return { ...context, editShops, optionOf, approve };
}

test("a new shop link stays private until the organiser adds it to a link", async () => {
  const { links, openAs, editShops, optionOf, approve } = await withOffers();
  const parent = await openAs(links.class);
  expect(shops(await parent.see())).toEqual({ Moon: MOON, Mars: [] });

  await editShops("Mars", () => [shop("https://example.com/mars?size=500&utm_source=chat")]);
  expect(shops(await parent.see())).toEqual({ Moon: MOON, Mars: [] });

  const mars = await optionOf("Mars");
  expect(mars.offers).toMatchObject([{ url: "https://example.com/mars?size=500" }]);
  await approve([mars.id], [mars.offers[0]!.id]);
  expect(shops(await parent.see())).toEqual({ Mars: ["https://example.com/mars?size=500"] });
});

test("changes to a shop link reach the links that already show it", async () => {
  const { links, openAs, editShops } = await withOffers();
  const parent = await openAs(links.class);
  const grandma = await openAs(links.family);
  const price = { amountMinor: 1050, currency: "EUR" as const };

  await editShops("Moon", ([first, second]) => [{ ...second!, price }, first!]);
  const seen = (await parent.see()).wishes[0]!.options[0]!.offers;
  expect(seen).toMatchObject([{ url: MOON[1], price }, { url: MOON[0] }]);

  await editShops("Moon", ([, first]) => [first!]);
  for (const guest of [parent, grandma]) {
    expect(shops(await guest.see())).toMatchObject({ Moon: [MOON[0]] });
  }
});

test("a shop link cannot reach a link by borrowing the ID of another one", async () => {
  const { links, openAs, editShops, optionOf } = await withOffers();
  const parent = await openAs(links.class);
  const { id } = (await optionOf("Moon")).offers[0]!;
  await editShops("Mars", () => [{ ...shop("https://example.com/mars"), id }]);
  expect(shops(await parent.see())).toEqual({ Moon: MOON, Mars: [] });
});

test("only shop links of approved options can be approved", async () => {
  const { approve, optionOf } = await withOffers();
  const moon = await optionOf("Moon");
  const galaxy = await optionOf("Galaxy");
  const attempts = [
    () => approve([moon.id], [galaxy.offers[0]!.id]),
    () => approve([moon.id], ["nonsense"]),
    () => approve([], [moon.offers[0]!.id]),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toMatchObject(refused("invalid"));
});

test("unsafe, repeated and too many shop links are refused", async () => {
  const { editShops, puzzle } = await withOffers();
  const before = await puzzle();
  const numbered = (count: number) =>
    Array.from({ length: count }, (_, i) => shop(`https://example.com/${i}`));
  const attempts = [
    [shop("javascript:alert(1)")],
    [shop("http://example.com/mars")],
    [shop("https://127.0.0.1/mars")],
    [shop("https://example.com/mars"), shop("https://example.com/mars?utm_source=chat")],
    numbered(LIMITS.offersPerOption + 1),
  ];
  for (const offers of attempts) {
    const attempt = () => editShops("Mars", () => offers);
    await expect(attempt).rejects.toMatchObject(refused("invalid"));
  }
  expect(await puzzle()).toEqual(before);
  await editShops("Mars", () => numbered(LIMITS.offersPerOption));
});

/** What is left of a gift once its guest can't open the list any more. */
const bare = { optionLabel: "Moon", offers: [], listTitle: null };

test("a gift remembers the shops of its link, and only those", async () => {
  const { links, openAs, reserve, mine, optionOf, approve, editShops } = await withOffers();
  const moon = await optionOf("Moon");
  await approve([moon.id], [moon.offers[0]!.id]);
  const parent = await openAs(links.class);
  await reserve(links.class, parent.session, "Moon");
  // The organiser takes the shop away again, but the guest already agreed to this.
  await editShops("Moon", () => []);
  const [gift] = await mine(parent.session);
  expect(gift).toMatchObject({ optionId: moon.id, listTitle: "Leo's birthday" });
  expect(gift!.offers.map(({ url }) => url)).toEqual([MOON[0]]);
});

test.each(["revoked", "replaced", "expired", "closed"])(
  "shops and the name of the list end with a link that is %s",
  async (how) => {
    const { t, links, openAs, reserve, mine, owner, listId, closeList } = await withOffers();
    const share = (await owner.query(api.owner.shares.forList, { listId })).at(-1);
    const shareId = share!.id;
    const parent = await openAs(links.class);
    await reserve(links.class, parent.session, "Moon");
    if (how === "revoked") await owner.mutation(api.owner.shares.revoke, { shareId });
    if (how === "replaced") await owner.action(api.owner.shares.rotate, { shareId, version: 1 });
    if (how === "closed") await closeList();
    if (how === "expired") {
      const { publicId } = links.class;
      await t.mutation(internal.testing.setShare, { publicId, expiresAt: Date.now() });
    }
    const gifts = await mine(parent.session);
    expect(gifts).toMatchObject([bare]);
    expect(JSON.stringify(gifts)).not.toMatch(/example\.|birthday/);
  },
);
