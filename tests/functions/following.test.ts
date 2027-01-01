import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { selectedWishes } from "../../shared/selection.ts";
import { leo } from "../fixtures/leo.ts";
import { editable, plain, plainLink, simpleWish, withOwners } from "./owners.ts";

const euro = (amount: number) => ({ amountMinor: amount * 100, currency: "EUR" as const });

/** A new link for guests that shows everything and follows the list. */
async function withFollower(cap: ReturnType<typeof euro> | null = null) {
  const context = await withOwners();
  const { owner, listId, list, openAs } = context;
  const approve = async () => {
    const { revision, wishes } = await list();
    const everything = wishes.flatMap(({ options }) =>
      options.flatMap(({ id, offers }) => [id, ...offers.map((offer) => offer.id)]),
    );
    return {
      listRevision: revision,
      wishes: selectedWishes(wishes, everything, cap).map(({ id, revision, options }) => ({
        wishId: id,
        revision,
        optionIds: options.map((option) => option.id),
        offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
      })),
    };
  };
  const shareId = await owner.action(api.owner.shares.publish, {
    listId,
    draftKey: randomSecret(),
    role: "guest",
    label: "Everyone",
    ...plainLink,
    cap,
    follows: true,
    ...(await approve()),
  });
  const { publicId, secret } = await owner.action(api.owner.shares.reveal, { shareId });
  const guest = await openAs({ publicId, secret: secret! });
  const titles = async () => (await guest.see()).wishes.map(({ title }) => title);
  const add = (title: string, links?: { shareId: string; shown: boolean }[], price = plain.price) =>
    owner.mutation(api.owner.wishes.add, {
      listId,
      wish: { ...simpleWish(title), options: [{ ...plain, price }] },
      ...(links && { links }),
    });
  /** Saves an idea of the list with something else, without a word about the links. */
  const change = async (title: string, changes: object) => {
    const wish = (await list()).wishes.find((one) => one.title === title)!;
    const { id: wishId, revision } = wish;
    const edited = { ...editable(wish), ...changes };
    return owner.mutation(api.owner.wishes.update, { wishId, revision, wish: edited });
  };
  return { ...context, shareId, guest, titles, add, change };
}

test("new ideas and changes show by themselves on a link that follows the list", async () => {
  const { guest, titles, add, change, list, view, links, exchange } = await withFollower();
  const { marker } = await guest.see();
  await add("A football");
  expect(await titles()).toEqual(["One space puzzle", "A football"]);
  expect((await guest.see()).marker).not.toBe(marker);

  await change("A football", { title: "A red football" });
  expect(await titles()).toEqual(["One space puzzle", "A red football"]);
  const [puzzle] = (await list()).wishes;
  // The older links show the puzzle as well, so they still need to be asked about.
  const more = { ...plain, label: "Saturn" };
  const { options } = editable(puzzle!);
  await change("One space puzzle", { options: [...options, more] });
  const seen = (await guest.see()).wishes[0]!.options.map(({ label }) => label);
  expect(seen).toEqual(["Moon", "Mars", "Galaxy", "Saturn"]);
  const parent = (await exchange(links.class))!;
  const theirs = (await view(links.class, parent))!;
  expect(theirs.wishes.map(({ title }) => title)).toEqual(["One space puzzle"]);
  expect(theirs.wishes[0]!.options.map(({ label }) => label)).toEqual(["Moon", "Mars"]);
});

test("what the organiser takes off a link never comes back by itself", async () => {
  const { shareId, titles, add, change, owner, list } = await withFollower();
  await add("A secret", [{ shareId, shown: false }]);
  expect(await titles()).toEqual(["One space puzzle"]);
  await change("A secret", { note: "Still one" });
  expect(await titles()).toEqual(["One space puzzle"]);

  const secret = (await list()).wishes[1]!;
  const save = (shown: boolean) => async () => {
    const { id: wishId, revision } = (await list()).wishes[1]!;
    const links = [{ shareId, shown, added: [] }];
    await owner.mutation(api.owner.wishes.update, {
      wishId,
      revision,
      wish: editable(secret),
      links,
    });
  };
  await save(true)();
  expect(await titles()).toEqual(["One space puzzle", "A secret"]);
  await save(false)();
  expect(await titles()).toEqual(["One space puzzle"]);
});

test("the form can put an idea on a link that doesn't follow the list", async () => {
  const { owner, listId, list, links, openAs, add } = await withFollower();
  const all = await owner.query(api.owner.shares.forList, { listId });
  const family = all.find(({ label }) => label === leo.shares.family.label)!;
  const grandma = await openAs(links.family);
  await add("A football");
  expect((await grandma.see()).wishes).toHaveLength(1);
  const { id: wishId, revision, ...wish } = (await list()).wishes[1]!;
  await owner.mutation(api.owner.wishes.update, {
    wishId,
    revision,
    wish: editable(wish),
    links: [{ shareId: family.id, shown: true, added: [] }],
  });
  expect((await grandma.see()).wishes.map(({ title }) => title)).toContain("A football");
});

test("what costs too much waits until it doesn't, and so does what has no price yet", async () => {
  const context = await withFollower(euro(20));
  const { titles, add, change, guest } = context;
  // Galaxy costs 28.
  const labels = async () => (await guest.see()).wishes[0]!.options.map(({ label }) => label);
  expect(await labels()).toEqual(["Moon", "Mars"]);
  await add("A bike");
  await add("A book", undefined, euro(12) as never);
  expect(await titles()).toEqual(["One space puzzle", "A book"]);
  await change("A bike", { options: [{ ...plain, price: euro(19) }] });
  expect(await titles()).toEqual(["One space puzzle", "A bike", "A book"]);
  const { options } = await galaxyAt(15);
  await change("One space puzzle", { options });
  expect(await labels()).toEqual(["Moon", "Mars", "Galaxy"]);

  async function galaxyAt(amount: number) {
    const puzzle = editable((await context.list()).wishes[0]!);
    return {
      options: puzzle.options.map((option) =>
        option.label === "Galaxy" ? { ...option, price: euro(amount) } : option,
      ),
    };
  }
});

test("nobody is asked to chip in for more than the highest price, unless somebody says so", async () => {
  const { titles, owner, listId, shareId } = await withFollower(euro(20));
  const fund = {
    ...simpleWish("A telescope"),
    kind: "contribution" as const,
    options: [{ ...plain, price: euro(120) }],
  };
  await owner.mutation(api.owner.wishes.add, { listId, wish: fund });
  expect(await titles()).toEqual(["One space puzzle"]);
  const links = [{ shareId, shown: true }];
  await owner.mutation(api.owner.wishes.add, { listId, wish: { ...fund, title: "A bike" }, links });
  expect(await titles()).toEqual(["One space puzzle", "A bike"]);
});
