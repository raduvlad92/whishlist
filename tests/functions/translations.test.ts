import { afterEach, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import type { FinishedTexts } from "../../shared/contracts.ts";
import type { Language } from "../../shared/languages.ts";
import type { Taken } from "../../shared/translations.ts";
import type { Link } from "../fixtures/leo.ts";
import { simpleWish, withOwners } from "./owners.ts";
import { DAY, setup } from "./setup.ts";

const MINUTE = 60_000;
afterEach(() => vi.unstubAllEnvs());

/** What the model would have brought back. It marks every text with the language. */
const translated = (
  { ideas }: Taken,
  language: Language,
  leaveOut: string[] = [],
): FinishedTexts => ({
  ideas: ideas.map(({ id, ticket, texts }) => {
    const done = texts.filter((text) => !leaveOut.includes(text));
    return {
      id,
      ticket,
      texts: done.map((from) => ({ from, to: `${from} (${language})` })),
      isComplete: done.length === texts.length,
    };
  }),
});

async function withReaders() {
  const context = await withOwners();
  const { t, owner, listId, exchange } = context;
  const finish = (finished: FinishedTexts) =>
    t.mutation(internal.jobs.translations.finish, finished);

  /** A browser with a link, in the language that its guest has chosen. */
  const openIn = async (link: Link, language: Language) => {
    const sessionDigest = (await exchange(link))!;
    const visit = { publicId: link.publicId, sessionDigest, ownerDigest: null };
    const see = async () => {
      const list = await t.query(internal.guest.lists.view, {
        ...visit,
        language,
        preferred: null,
        now: Date.now(),
      });
      if (!list || list === "own_list") throw new Error("Can't open it");
      return list.translation;
    };
    const take = async (): Promise<Taken> => {
      const taken = await t.mutation(internal.guest.translations.take, { ...visit, language });
      if (!taken || taken === "own_list") throw new Error("Can't open it");
      return taken;
    };
    const translate = async () => finish(translated(await take(), language));
    return { sessionDigest, see, take, translate };
  };

  const ownTake = async (language: Language, list: string | null = listId) => {
    const taken = await owner.mutation(internal.owner.translations.take, { listId: list, language });
    if (!taken || taken === "signed_out") throw new Error("Not theirs");
    return taken;
  };
  const ownSee = async (language: Language) =>
    (await owner.query(api.owner.translations.forList, { listId, language }))!;
  return { ...context, finish, openIn, ownTake, ownSee };
}

const textsOf = (taken: Taken) => taken.ideas.flatMap(({ texts }) => texts);

test("the first guest has a list translated, and everyone after them reads it", async () => {
  const { links, openIn } = await withReaders();
  const guest = await openIn(links.class, "de");
  expect(await guest.see()).toEqual({ language: "de", texts: [], missing: 1 });
  await guest.translate();
  const read = await guest.see();
  expect(read.missing).toBe(0);
  expect(read.texts).toContainEqual({ from: "One space puzzle", to: "One space puzzle (de)" });
  expect(read.texts).toContainEqual({ from: "Mars", to: "Mars (de)" });

  const other = await openIn(links.class, "de");
  expect(await other.see()).toEqual(read);
  expect(await other.take()).toEqual({ ideas: [], next: "nothing" });
  // A language is on its own.
  expect((await (await openIn(links.class, "fr")).see()).missing).toBe(1);
});

test("a list is in the language that its guest chose, or else the link, or else the browser", async () => {
  const { t, links, exchange, owner, listId } = await withOwners();
  const sessionDigest = (await exchange(links.class))!;
  const ask = async (language: Language | null, preferred: Language | null) => {
    const visit = { publicId: links.class.publicId, sessionDigest, ownerDigest: null };
    const args = { ...visit, language, preferred, now: Date.now() };
    const list = await t.query(internal.guest.lists.view, args);
    return list && list !== "own_list" ? list.translation.language : null;
  };
  expect(await ask("fr", "ro")).toBe("fr");
  expect(await ask(null, "ro")).toBe("ro");
  expect(await ask(null, null)).toBe("en");

  // As if the organiser had set it for all of their links.
  for (const { id } of await owner.query(api.owner.shares.forList, { listId })) {
    await t.run((ctx) => ctx.db.patch("shares", id, { language: "it" }));
  }
  expect(await ask(null, "ro")).toBe("it");
  expect(await ask("fr", "ro")).toBe("fr");
});

test("a link says nothing in any language about what it leaves out", async () => {
  const { links, openIn, ownTake, finish } = await withReaders();
  // The organiser reads everything first, so all of it is translated.
  await finish(translated(await ownTake("de"), "de"));
  const guest = await openIn(links.class, "de");
  const seen = JSON.stringify(await guest.see());
  expect(seen).toContain("Mars");
  expect(seen).not.toContain("Galaxy");
  // Nothing is missing for this guest, and nothing is asked about the rest.
  expect(await guest.see()).toMatchObject({ missing: 0 });

  const first = await openIn(links.class, "fr");
  expect(textsOf(await first.take())).not.toContain("Galaxy");
});

test("only one reader at a time asks, and another one can if no answer comes", async () => {
  const { links, openIn, finish } = await withReaders();
  const guest = await openIn(links.class, "de");
  const other = await openIn(links.class, "de");
  const lost = await guest.take();
  expect(lost.ideas).toHaveLength(1);
  expect(await other.take()).toEqual({ ideas: [], next: "wait" });
  vi.advanceTimersByTime(MINUTE);
  const second = await other.take();
  expect(second.ideas).toHaveLength(1);
  // The first answer is late, and the second one counts.
  await finish(translated(lost, "fr"));
  expect((await guest.see()).texts).toEqual([]);
  await finish(translated(second, "de"));
  expect((await guest.see()).missing).toBe(0);
});

test("what could not be translated is tried again later, and not over and over", async () => {
  const { links, openIn, finish } = await withReaders();
  const guest = await openIn(links.class, "de");
  await finish(translated(await guest.take(), "de", ["Mars"]));
  expect((await guest.see()).texts).not.toContainEqual(expect.objectContaining({ from: "Mars" }));
  expect((await guest.see()).missing).toBe(1);
  expect(await guest.take()).toEqual({ ideas: [], next: "nothing" });
  vi.advanceTimersByTime(11 * MINUTE);
  expect(textsOf(await guest.take())).toEqual(["Mars"]);
});

test("a text that is in the right language already stays as it is", async () => {
  const { links, openIn, finish } = await withReaders();
  const guest = await openIn(links.class, "en");
  const { ideas } = await guest.take();
  const same = ideas.map(({ id, ticket, texts }) => ({
    id,
    ticket,
    texts: texts.map((text) => ({ from: text, to: text })),
    isComplete: true,
  }));
  await finish({ ideas: same });
  expect(await guest.see()).toEqual({ language: "en", texts: [], missing: 0 });
});

test("an edit takes its old translation away, and only that", async () => {
  const { links, openIn, editPuzzle, finish } = await withReaders();
  const guest = await openIn(links.class, "de");
  await guest.translate();
  await editPuzzle(() => ({ title: "Two space puzzles" }));
  const { texts, missing } = await guest.see();
  expect(missing).toBe(1);
  expect(texts).toContainEqual({ from: "Mars", to: "Mars (de)" });
  expect(JSON.stringify(texts)).not.toContain("One space puzzle");

  // Something else is written while the answer is on its way.
  const taken = await guest.take();
  expect(textsOf(taken)).toEqual(["Two space puzzles"]);
  await editPuzzle(() => ({ title: "Three space puzzles" }));
  await finish(translated(taken, "de"));
  expect(JSON.stringify((await guest.see()).texts)).not.toContain("Two space puzzles");
  expect(textsOf(await guest.take())).toEqual(["Three space puzzles"]);
});

test("guests read their own gifts in their language", async () => {
  const { t, links, openIn, reserve } = await withReaders();
  const guest = await openIn(links.class, "de");
  await guest.translate();
  const { sessionDigest } = guest;
  await reserve(links.class, sessionDigest, "Mars");
  const mine = async (language: Language) =>
    t.query(internal.guest.receipts.mine, { sessionDigest, language, now: Date.now() });
  const { receipts, texts } = await mine("de");
  expect(receipts).toMatchObject([{ wishTitle: "One space puzzle", optionLabel: "Mars" }]);
  expect(texts).toEqual([
    { from: "One space puzzle", to: "One space puzzle (de)" },
    { from: "Mars", to: "Mars (de)" },
  ]);
  expect((await mine("fr")).texts).toEqual([]);
});

test("organisers read their own ideas, private ones too, and nobody else's", async () => {
  const { t, owner, stranger, listId, finish, ownTake, ownSee } = await withReaders();
  const { forList, forPrivateIdeas } = api.owner.translations;
  const { add, update, remove, mine } = api.owner.privateIdeas;
  await finish(translated(await ownTake("ro"), "ro"));
  expect((await ownSee("ro")).texts).toContainEqual({ from: "Moon", to: "Moon (ro)" });
  expect(await stranger.query(forList, { listId, language: "ro" })).toBeNull();
  const take = { listId, language: "ro" as const };
  expect(await stranger.mutation(internal.owner.translations.take, take)).toBeNull();
  expect(await t.mutation(internal.owner.translations.take, take)).toBe("signed_out");

  const idea = {
    profileName: "Anna",
    title: "Silver ring",
    details: "Size 54",
    price: null,
    url: "",
    note: "She liked it",
    date: null,
    tags: ["secret tag"],
  };
  await owner.mutation(add, { idea });
  const taken = await ownTake("de", null);
  expect(textsOf(taken)).toEqual(["Silver ring", "Size 54", "She liked it"]);
  await finish(translated(taken, "de"));
  const see = async () => (await owner.query(forPrivateIdeas, { language: "de" })).texts;
  expect(await see()).toHaveLength(3);
  expect((await stranger.query(forPrivateIdeas, { language: "de" })).texts).toEqual([]);

  const [saved] = (await owner.query(mine, {})).ideas;
  const edit = { ideaId: saved!.id, revision: saved!.revision, idea: { ...idea, note: null } };
  await owner.mutation(update, edit);
  expect(await see()).toHaveLength(2);
  const [edited] = (await owner.query(mine, {})).ideas;
  await owner.mutation(remove, { ideaId: edited!.id, revision: edited!.revision });
  const left = await t.run((ctx) => ctx.db.query("translations").collect());
  expect(JSON.stringify(left)).not.toContain("ring");
});

test("a long list is translated in parts", async () => {
  const { owner, listId, ownTake, ownSee, finish } = await withReaders();
  for (let index = 0; index < 44; index++) {
    await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish(`Idea number ${index}`) });
  }
  const first = await ownTake("de");
  expect(first.ideas).toHaveLength(40);
  expect(first.next).toBe("more");
  await finish(translated(first, "de"));
  const second = await ownTake("de");
  expect(second.next).toBe("nothing");
  await finish(translated(second, "de"));
  expect((await ownSee("de")).missing).toBe(0);
});

test("there is only so much of it in one day, for everyone together as well", async () => {
  const { t, owner, listId, ownTake } = await withReaders();
  const { accountId } = (await t.run((ctx) => ctx.db.query("lists").first()))!;
  await ownTake("de");
  const counts = await t.run((ctx) => ctx.db.query("translationCounts").collect());
  expect(counts).toHaveLength(2);
  expect(counts[0]!.characters).toBeGreaterThan(50);

  const use = (whose: typeof accountId | null, used: number) =>
    t.run(async (ctx) => {
      const row = counts.find((count) => count.accountId === whose)!;
      await ctx.db.patch("translationCounts", row._id, { characters: used });
    });
  await use(accountId, 100_000);
  expect(await ownTake("fr")).toEqual({ ideas: [], next: "nothing" });
  await use(accountId, 0);
  await use(null, 200_000);
  expect(await ownTake("fr")).toEqual({ ideas: [], next: "nothing" });
  vi.advanceTimersByTime(DAY);
  expect((await ownTake("fr")).ideas.length).toBeGreaterThan(0);
  expect(await owner.query(api.owner.lists.get, { listId })).not.toBeNull();
});

test("switched off, nothing new is translated and the rest stays", async () => {
  const { links, openIn } = await withReaders();
  const guest = await openIn(links.class, "de");
  await guest.translate();
  vi.stubEnv("PAUSED", "translations");
  expect((await guest.see()).texts.length).toBeGreaterThan(0);
  const other = await openIn(links.class, "fr");
  expect(await other.see()).toEqual({ language: "fr", texts: [], missing: 0 });
  expect(await other.take()).toEqual({ ideas: [], next: "nothing" });
});

test("nobody without the link has anything translated", async () => {
  const { t, links } = await setup();
  const visit = { publicId: links.class.publicId, sessionDigest: "nobody", ownerDigest: null };
  const args = { ...visit, language: "de" as const };
  expect(await t.mutation(internal.guest.translations.take, args)).toBeNull();
});
