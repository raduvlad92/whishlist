import type { Language } from "../../shared/languages.ts";
import { type Next, type Taken, textsToRead, type Translation } from "../../shared/translations.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { env, type MutationCtx, type QueryCtx } from "../_generated/server";
import { isPaused } from "./pauses.ts";
import { newOpaqueValue } from "./shares.ts";

/**
 * Ideas in the language of whoever reads them. Our Worker translates them, because that is where the
 * computers for it are. A page that lacks something asks the Worker, which takes the texts here and
 * brings their translations back, see convex/jobs/translations.ts.
 */

type Row = Doc<"translations">;

/** An idea, with those of its texts that somebody can see. */
export type Source = { of: Row["of"]; texts: string[] };

/** What a link shows of an idea, or all of it. */
export const sourceOf = (
  { _id, title, note, terms }: Doc<"wishes">,
  options: Pick<Doc<"options">, "label">[],
): Source => ({
  of: _id,
  texts: textsToRead([
    title,
    note,
    ...terms.map(({ text }) => text),
    ...options.map(({ label }) => label),
  ]),
});

const findRow = (ctx: QueryCtx, of: Row["of"], language: Language) =>
  ctx.db
    .query("translations")
    .withIndex("by_of_and_language", (q) => q.eq("of", of).eq("language", language))
    .unique();

const missingIn = (row: Row | null, texts: string[]) =>
  texts.filter((text) => !row?.texts.some(({ from }) => from === text));

/** Says nothing about texts that are not in the sources, such as those that a link leaves out. */
export async function translationOf(
  ctx: QueryCtx,
  language: Language,
  sources: Source[],
): Promise<Translation> {
  const rows = await Promise.all(sources.map(({ of }) => findRow(ctx, of, language)));
  const known = new Map<string, string>();
  for (const [index, { texts }] of sources.entries()) {
    for (const { from, to } of rows[index]?.texts ?? []) {
      if (to !== null && texts.includes(from)) known.set(from, to);
    }
  }
  const lacking = sources.filter(({ texts }, index) => missingIn(rows[index]!, texts).length > 0);
  return {
    language,
    texts: [...known].map(([from, to]) => ({ from, to })),
    missing: isPaused("translations") ? 0 : lacking.length,
  };
}

/** The Worker does this much at once, and answers after a few seconds. */
const IDEAS_AT_ONCE = 40;
const CHARACTERS_AT_ONCE = 12_000;
/** Long enough for an answer. After that, somebody else can try. */
const ANSWER_TIME = 45_000;
/** What did not work is not tried again right away, which would only use up what we have for a day. */
export const REST_AFTER_FAILURE = 10 * 60 * 1000;

/**
 * In one day. Cloudflare translates about 250,000 characters a day for free, and then refuses or
 * charges us, depending on the plan. A long list into all languages takes some 30,000.
 */
const CHARACTERS_PER_DAY = { account: 100_000, everyone: 200_000 };
/** What stands in for the model on a developer's machine costs nothing, and tests need a lot. */
const mostOfAll = () => (env.APP_ENV === "local" ? Infinity : CHARACTERS_PER_DAY.everyone);

/** Hands out the texts that are missing, as far as nobody else is at them. */
export async function takeTexts(
  ctx: MutationCtx,
  accountId: Id<"accounts">,
  language: Language,
  sources: Source[],
): Promise<Taken> {
  const ideas: Taken["ideas"] = [];
  if (isPaused("translations")) return { ideas, next: "nothing" };
  const now = Date.now();
  const own = await countFor(ctx, accountId);
  const all = await countFor(ctx, null);
  const room = Math.min(
    CHARACTERS_PER_DAY.account - own.characters,
    mostOfAll() - all.characters,
  );
  let characters = 0;
  let next: Next = "nothing";
  for (const { of, texts: wanted } of sources) {
    const row = await findRow(ctx, of, language);
    const texts = missingIn(row, wanted);
    if (texts.length === 0) continue;
    if (row && row.restsUntil > now) {
      if (row.ticket) next = "wait";
      continue;
    }
    const length = texts.join("").length;
    if (characters + length > room) break;
    const isFull = ideas.length === IDEAS_AT_ONCE || characters + length > CHARACTERS_AT_ONCE;
    if (isFull && ideas.length > 0) {
      next = "more";
      break;
    }
    characters += length;
    const ticket = newOpaqueValue();
    const taken = { ticket, restsUntil: now + ANSWER_TIME };
    const id =
      row?._id ??
      (await ctx.db.insert("translations", { accountId, of, language, texts: [], ...taken }));
    if (row) await ctx.db.patch("translations", row._id, taken);
    ideas.push({ id, ticket, texts });
  }
  if (characters > 0) {
    await own.add(characters);
    await all.add(characters);
  }
  return { ideas, next };
}

async function countFor(ctx: MutationCtx, accountId: Id<"accounts"> | null) {
  const row = await ctx.db
    .query("translationCounts")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .unique();
  const day = new Date().toISOString().slice(0, 10);
  const characters = row?.day === day ? row.characters : 0;
  const add = async (more: number) => {
    const count = { day, characters: characters + more };
    if (row) await ctx.db.patch("translationCounts", row._id, count);
    else await ctx.db.insert("translationCounts", { accountId, ...count });
  };
  return { characters, add };
}

const rowsOf = (ctx: QueryCtx, of: Row["of"]) =>
  ctx.db
    .query("translations")
    .withIndex("by_of_and_language", (q) => q.eq("of", of))
    .collect();

/** For after an edit: a translation goes together with the text that it was made from. */
export async function keepTranslations(ctx: MutationCtx, { of, texts }: Source): Promise<void> {
  for (const row of await rowsOf(ctx, of)) {
    const kept = row.texts.filter(({ from }) => texts.includes(from));
    if (kept.length === row.texts.length && row.restsUntil === 0) continue;
    // Whatever is on its way may be about a text that is gone, and what failed may work now.
    await ctx.db.patch("translations", row._id, { texts: kept, ticket: null, restsUntil: 0 });
  }
}

export async function dropTranslations(ctx: MutationCtx, of: Row["of"]): Promise<void> {
  for (const { _id } of await rowsOf(ctx, of)) await ctx.db.delete("translations", _id);
}
