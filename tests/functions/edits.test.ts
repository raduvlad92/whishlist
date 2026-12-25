import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import type { ListView } from "../../shared/contracts.ts";
import type { LinkAnswer } from "../../shared/edits.ts";
import type { Price } from "../../shared/money.ts";
import { withCap } from "../fixtures/leo.ts";
import { type OwnWish, plain, refused, withOwners } from "./owners.ts";

const euro = (amount: number): Price => ({ amountMinor: amount * 100, currency: "EUR" });
const labels = ({ wishes }: ListView) =>
  wishes.flatMap(({ options }) => options.map(({ label }) => label));
const NEW_TITLE = { title: "Any space puzzle" };
const withSaturn = ({ options }: OwnWish) => ({
  options: [...options, { ...plain, label: "Saturn", price: euro(14) }],
});

/** Leo's list with the page of the puzzle open. */
async function withLinks(fixture?: Parameters<typeof withOwners>[0]) {
  const context = await withOwners(fixture);
  const { owner, puzzle, openAs, links } = context;
  const showing = async () =>
    owner.query(api.owner.shares.forWish, { wishId: (await puzzle()).id });
  const [leo, family, parents] = (await showing()).map(({ id }) => id);
  /** An answer for each link: whether it shows the change, and what else. */
  const answer = (shareId: string | undefined, added: LinkAnswer["added"] = [], shown = true) => ({
    shareId: shareId!,
    shown,
    added,
  });
  const parent = await openAs(links.class);
  const grandma = await openAs(links.family);
  return { ...context, showing, answer, ids: { leo, family, parents }, parent, grandma };
}

test("a different gift needs an answer for every link that shows it", async () => {
  const { editPuzzle, puzzle, answer, ids, parent, grandma } = await withLinks();
  const before = await puzzle();
  const seen = await parent.see();
  for (const answers of [[], [answer(ids.leo), answer(ids.family)]]) {
    const attempt = editPuzzle(() => NEW_TITLE, answers);
    await expect(attempt).rejects.toMatchObject(refused("links_changed"));
  }
  expect(await puzzle()).toEqual(before);
  expect(await parent.see()).toEqual(seen);

  await editPuzzle(
    () => NEW_TITLE,
    [answer(ids.leo), answer(ids.family, [], false), answer(ids.parents)],
  );
  expect((await parent.see()).wishes).toMatchObject([NEW_TITLE]);
  expect((await grandma.see()).wishes).toEqual([]);
});

test("small changes reach every link without a question", async () => {
  const { editPuzzle, parent, grandma } = await withLinks();
  const change = { note: "Ages 7 and up", tags: ["LEGO"], mostWanted: false };
  await editPuzzle(
    ({ options }) => ({
      ...change,
      options: options.map((option) => ({ ...option, price: euro(10), offers: [] })),
    }),
    [],
  );
  for (const guest of [parent, grandma]) {
    expect((await guest.see()).wishes).toMatchObject([{ note: "Ages 7 and up" }]);
  }
});

test("only links that show an option have to agree to its new name", async () => {
  const { editPuzzle, answer, ids, parent } = await withLinks();
  const seen = await parent.see();
  const rename = ({ options }: OwnWish) => ({
    options: options.map((option) =>
      option.label === "Galaxy" ? { ...option, label: "Milky Way" } : option,
    ),
  });
  await editPuzzle(rename, [answer(ids.leo), answer(ids.family)]);
  // An edit always gives open pages something to load, but there is nothing about this in it.
  expect(labels(await parent.see())).toEqual(labels(seen));
  expect(JSON.stringify(await parent.see())).not.toContain("Milky Way");
});

test("something new reaches exactly the links it was ticked for", async () => {
  const { editPuzzle, answer, ids, parent, grandma, puzzle } = await withLinks();
  await editPuzzle(withSaturn, []);
  expect(labels(await grandma.see())).toEqual(["Moon", "Mars", "Galaxy"]);

  const withShops = ({ options: [moon, ...rest] }: OwnWish) => ({
    options: [
      {
        ...moon!,
        offers: [...moon!.offers, { id: null, url: "https://shop.example/moon", price: null }],
      },
      ...rest,
      {
        ...plain,
        label: "Pluto",
        offers: [{ id: null, url: "https://shop.example/pluto", price: null }],
      },
    ],
  });
  await editPuzzle(withShops, [
    answer(ids.parents, [{ option: 0, offer: 2 }]),
    answer(ids.family, [{ option: 4, offer: null }]),
  ]);
  const [seen, seenByGrandma] = [await parent.see(), await grandma.see()];
  expect(labels(seen)).toEqual(["Moon", "Mars"]);
  expect(seen.wishes[0]!.options[0]!.offers).toHaveLength(3);
  expect(labels(seenByGrandma)).toEqual(["Moon", "Mars", "Galaxy", "Pluto"]);
  expect(seenByGrandma.wishes[0]!.options[0]!.offers).toHaveLength(2);
  expect(seenByGrandma.wishes[0]!.options[3]!.offers).toHaveLength(1);

  for (const added of [
    { option: 9, offer: null },
    { option: 1, offer: 0 },
    { option: -1, offer: null },
  ]) {
    const attempt = editPuzzle(() => ({}), [answer(ids.parents, [added])]);
    await expect(attempt).rejects.toMatchObject(refused("invalid"));
  }
  expect((await puzzle()).options).toHaveLength(5);
});

test("something new that costs too much for a link does not turn up later", async () => {
  const { editPuzzle, answer, ids, parent } = await withLinks(withCap);
  const pricedAt =
    (amount: number) =>
    ({ options }: OwnWish) => ({
      options: options.map((option) =>
        option.label === "Saturn" ? { ...option, price: euro(amount) } : option,
      ),
    });
  const expensive = ({ options }: OwnWish) => ({
    options: [...options, { ...plain, label: "Saturn", price: euro(16) }],
  });
  await editPuzzle(expensive, [answer(ids.parents, [{ option: 3, offer: null }])]);
  expect(labels(await parent.see())).toEqual(["Moon", "Mars"]);
  await editPuzzle(pricedAt(10), []);
  expect(labels(await parent.see())).toEqual(["Moon", "Mars"]);
});

test("what a link holds back has to be approved again as well", async () => {
  const { editPuzzle, answer, ids, parent } = await withLinks(withCap);
  const pricedAt =
    (amount: number) =>
    ({ options }: OwnWish) => ({
      options: options.map((option) => ({ ...option, price: euro(amount), offers: [] })),
    });
  await editPuzzle(pricedAt(30), []);
  expect((await parent.see()).wishes).toEqual([]);
  const others = [answer(ids.leo), answer(ids.family)];
  const attempt = editPuzzle(() => NEW_TITLE, others);
  await expect(attempt).rejects.toMatchObject(refused("links_changed"));
  await editPuzzle(() => NEW_TITLE, [...others, answer(ids.parents, [], false)]);
  await editPuzzle(pricedAt(10), []);
  expect((await parent.see()).wishes).toEqual([]);
});

test("a link that no longer works needs no answer", async () => {
  const { editPuzzle, showing, answer, ids, owner, t } = await withLinks();
  await owner.mutation(api.owner.shares.revoke, { shareId: ids.leo! });
  await t.run((ctx) => ctx.db.patch("shares", ids.family!, { expiresAt: Date.now() - 1 }));
  expect((await showing()).map(({ id }) => id)).toEqual([ids.family, ids.parents]);
  await editPuzzle(() => NEW_TITLE, [answer(ids.parents)]);
});

test("nobody else can ask which links show an idea", async () => {
  const { stranger, t, puzzle, showing } = await withLinks();
  const { id: wishId } = await puzzle();
  expect(await stranger.query(api.owner.shares.forWish, { wishId })).toEqual([]);
  expect(await stranger.query(api.owner.shares.forWish, { wishId: "nonsense" })).toEqual([]);
  await expect(t.query(api.owner.shares.forWish, { wishId })).rejects.toThrow();
  // The second one approved less.
  expect((await showing()).map(({ selection }) => selection.length)).toEqual([6, 6, 4]);
});

test("the question is the same whether or not somebody chose the idea", async () => {
  const ask = async (isChosen: boolean) => {
    const { showing, reserve, parent, links, editPuzzle } = await withLinks();
    if (isChosen) await reserve(links.class, parent.session, "Mars");
    const asked = (await showing()).map(({ label, role, cap, selection }) => {
      return { label, role, cap, count: selection.length };
    });
    const attempt = await editPuzzle(() => NEW_TITLE, []).catch(({ data }) => data);
    return { asked, attempt };
  };
  expect(await ask(true)).toEqual(await ask(false));
});
