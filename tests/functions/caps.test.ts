import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import type { ListView } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import type { Price } from "../../shared/money.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { withCap, withTelescope } from "../fixtures/leo.ts";
import { plainLink, refused, simpleWish, withOwners } from "./owners.ts";

const euro = (amount: number): Price => ({ amountMinor: amount * 100, currency: "EUR" });
const labels = ({ wishes }: ListView) =>
  wishes.flatMap(({ options }) => options.map(({ label }) => label));

/** Leo's list, where the class link stops at 15 euros. */
async function withLimit(fixture: Parameters<typeof withOwners>[0] = withCap) {
  const context = await withOwners(fixture);
  const { owner, listId, list, editPuzzle } = context;
  const shares = () => owner.query(api.owner.shares.forList, { listId });
  // The newest link comes first.
  const classLink = (await shares()).at(-1)!;
  const priced = (label: string, price: Price | null) =>
    editPuzzle(({ options }) => ({
      options: options.map((option) => (option.label === label ? { ...option, price } : option)),
    }));
  /** What the form sends for this highest price, or for something it would never send. */
  const approval = async (selection: Selection, cap: Price | null, previewed = cap) => {
    const { revision, wishes } = await list();
    return {
      label: "Neighbours",
      ...plainLink,
      cap,
      listRevision: revision,
      wishes: selectedWishes(wishes, selection, previewed).map(({ id, revision, options }) => ({
        wishId: id,
        revision,
        optionIds: options.map((option) => option.id),
        offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
      })),
    };
  };
  const everything = async (): Promise<Selection> =>
    (await list()).wishes.flatMap(({ options }) =>
      options.flatMap(({ id, offers }) => [id, ...offers.map((offer) => offer.id)]),
    );
  const showOn = async (title: string) => {
    const { id: wishId, revision } = (await list()).wishes.find((wish) => wish.title === title)!;
    const args = { shareId: classLink.id, wishId, revision, shown: true };
    return owner.mutation(api.owner.shares.showWish, args);
  };
  return { ...context, shares, classLink, priced, approval, everything, showOn };
}

test("a link never shows or reserves anything above its cap", async () => {
  const context = await withLimit();
  const { owner, listId, links, openAs, reserve, options, approval, everything } = context;
  const publish = async (cap: Price, previewed?: Price | null) =>
    owner.action(api.owner.shares.publish, {
      listId,
      draftKey: randomSecret(),
      role: "guest",
      ...(await approval(await everything(), cap, previewed)),
    });
  // Whatever the page sends, only what fits can be approved.
  await expect(publish(euro(15), null)).rejects.toMatchObject(refused("invalid"));
  await expect(publish({ ...euro(15), amountMinor: 0 })).rejects.toMatchObject(refused("invalid"));
  const shareId = await publish(euro(15));
  const { publicId, secret } = await owner.action(api.owner.shares.reveal, { shareId });
  const link = { publicId, secret: secret! };

  for (const one of [link, links.class]) {
    const { session, see } = await openAs(one);
    const seen = await see();
    expect(labels(seen)).toEqual(["Moon", "Mars"]);
    // Not in any other field either, and nothing says that there is a limit.
    expect(JSON.stringify(seen)).not.toMatch(/Galaxy|2800|galaxy|cap/);
    const attempt = await reserve(one, session, "Galaxy");
    expect(attempt).toEqual({ outcome: "unavailable" });
    expect(options.Galaxy).toBeDefined();
  }
});

test("a price that goes up takes an option off the link until it goes down again", async () => {
  const { links, openAs, priced, reserve, shares, owner, classLink, puzzle } = await withLimit();
  const parent = await openAs(links.class);
  const grandma = await openAs(links.family);
  const held = async () => (await shares()).at(-1)!.held;
  const before = await parent.see();

  await priced("Mars", euro(16));
  expect(labels(await parent.see())).toEqual(["Moon"]);
  expect(labels(await grandma.see())).toEqual(["Moon", "Mars", "Galaxy"]);
  expect(await held()).toEqual([(await puzzle()).id]);
  // A page that was open for longer still offers it.
  const stale = before.role === "guest" ? before.wishes[0]!.view : "";
  const late = await reserve(links.class, parent.session, "Mars", { view: stale });
  expect(late).toEqual({ outcome: "conflict", code: "changed" });
  // The organiser still sees it among what they approved.
  const share = await owner.query(api.owner.shares.get, { shareId: classLink.id });
  const mars = (await puzzle()).options.find(({ label }) => label === "Mars")!;
  expect(share!.selection).toContain(mars.id);

  for (const price of [null, { amountMinor: 1500, currency: "RON" as const }]) {
    await priced("Mars", price);
    expect(labels(await parent.see())).toEqual(["Moon"]);
  }
  await priced("Mars", euro(14));
  expect(labels(await parent.see())).toEqual(["Moon", "Mars"]);
  expect(await held()).toEqual([]);
});

test("a price that goes down never adds what was not approved", async () => {
  const { links, openAs, priced } = await withLimit();
  const parent = await openAs(links.class);
  await priced("Galaxy", euro(10));
  expect(labels(await parent.see())).toEqual(["Moon", "Mars"]);
});

test("shops and prices above the cap go, even if their option stays", async () => {
  const { links, openAs, editPuzzle, reserve } = await withLimit();
  const parent = await openAs(links.class);
  // Moon now costs 20 euros, except in the second shop.
  await editPuzzle(({ options: [moon, ...rest] }) => ({
    options: [{ ...moon!, price: euro(20) }, ...rest],
  }));
  const [moon] = (await parent.see()).wishes[0]!.options;
  expect(moon).toMatchObject({ price: null, offers: [{ price: euro(11) }] });
  expect(moon!.offers).toHaveLength(1);
  const result = await reserve(links.class, parent.session, "Moon");
  expect(result).toMatchObject({ outcome: "reserved", receipt: { price: null } });
  expect(JSON.stringify([await parent.see(), result])).not.toMatch(/2000|puzzles\/moon/);
});

test("nobody with a link notices a change to something it no longer shows", async () => {
  const { links, openAs, editPuzzle } = await withLimit();
  const parent = await openAs(links.class);
  const pricedAt = (amount: number) =>
    editPuzzle(({ options }) => ({
      options: options.map((option) => ({ ...option, price: euro(amount), offers: [] })),
    }));
  await pricedAt(30);
  const empty = await parent.see();
  expect(empty.wishes).toEqual([]);
  await pricedAt(31);
  expect(await parent.see()).toEqual(empty);
  await pricedAt(13);
  const back = await parent.see();
  expect(labels(back)).toEqual(["Moon", "Mars"]);
  expect(back.marker).not.toBe(empty.marker);
});

test("saving a link again approves what it shows then, and nothing that was held back", async () => {
  const { links, openAs, owner, priced, approval, classLink } = await withLimit();
  const parent = await openAs(links.class);
  const share = () => owner.query(api.owner.shares.get, { shareId: classLink.id });
  await priced("Mars", euro(16));
  const save = async (cap: Price | null) =>
    owner.mutation(api.owner.shares.update, {
      shareId: classLink.id,
      ...(await approval((await share())!.selection, cap)),
    });
  const before = await parent.see();
  await save(euro(15));
  // The greeting went, but not because of the cap.
  expect(labels(await parent.see())).toEqual(labels(before));
  await priced("Mars", euro(14));
  expect(labels(await parent.see())).toEqual(["Moon"]);
  await save(euro(11));
  expect((await parent.see()).wishes[0]!.options[0]!.offers).toHaveLength(1);
  await save(null);
  expect(await share()).toMatchObject({ cap: null });
});

test("an idea joins a link with a cap only as far as it fits", async () => {
  const { owner, listId, links, openAs, showOn, priced } = await withLimit();
  await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish("A football") });
  // Nobody knows what it costs.
  await expect(showOn("A football")).rejects.toMatchObject(refused("invalid"));
  await showOn("One space puzzle");
  const parent = await openAs(links.class);
  expect(labels(await parent.see())).toEqual(["Moon", "Mars"]);
  // It was too expensive when the organiser put the idea there, so it is not approved now.
  await priced("Galaxy", euro(10));
  expect(labels(await parent.see())).toEqual(["Moon", "Mars"]);
});

test("a contribution can be on a link with a cap", async () => {
  const { shares } = withCap;
  const { links, openAs, showOn } = await withLimit({ ...withTelescope, shares });
  const parent = await openAs(links.class);
  expect((await parent.see()).wishes).toHaveLength(1);
  await showOn("A telescope fund");
  expect((await parent.see()).wishes[1]).toMatchObject({ options: [{ price: euro(120) }] });
});
