import { v } from "convex/values";
import type { Price } from "../../shared/money.ts";
import { readPaste } from "../../shared/paste.ts";
import { isDecided } from "../../shared/pasteReview.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { LIMITS } from "../../shared/wishes.ts";
import type { Doc } from "../_generated/dataModel";
import { query, type QueryCtx } from "../_generated/server";
import { optionsOf } from "../lib/wishes.ts";
import { findOwnList, requireAccount } from "./account.ts";
import { profilesOf } from "./profiles.ts";

/**
 * Everything an organiser entered, for a file that they can keep. People may read that file, so its
 * fields have plain names, and it has titles instead of our IDs. Nothing in it says what guests
 * did, and it has no address of a link either, because whoever finds one could open the list. The
 * page puts the names of files where we say which picture it is, see web/owner/collect.ts.
 */

const day = (moment: number) => new Date(moment).toISOString();
const amount = (price: Price | null) =>
  price && { amount: (price.amountMinor / 100).toFixed(2), currency: price.currency };

/** What does not belong to a list, and which lists there are. Each of them is a question of its own. */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const account = await requireAccount(ctx);
    const people = await profilesOf(ctx, account);
    const names = new Map(people.map(({ _id, displayName }) => [_id, displayName]));
    const ideas = await ctx.db
      .query("privateIdeas")
      .withIndex("by_account", (q) => q.eq("accountId", account._id))
      .collect();
    const lists = await ctx.db
      .query("lists")
      .withIndex("by_account_and_state", (q) => q.eq("accountId", account._id))
      .collect();
    return {
      memberSince: day(account._creationTime),
      people: people.map(({ displayName }) => displayName),
      privateIdeas: ideas.map((idea) => ({
        title: idea.title,
        for: names.get(idea.profileId)!,
        details: idea.details,
        price: amount(idea.price),
        shop: idea.url,
        picture: idea.picture?.id ?? null,
        note: idea.note,
        date: idea.date,
        tags: idea.tags,
        status: idea.status,
        settledAt: idea.settledAt && day(idea.settledAt),
        addedAt: day(idea._creationTime),
      })),
      listIds: lists.sort((a, b) => a._creationTime - b._creationTime).map(({ _id }) => _id),
    };
  },
});

export const list = query({
  args: { listId: v.string() },
  handler: async (ctx, { listId }) => {
    const list = await findOwnList(ctx, listId);
    if (!list) return null;
    const profile = await ctx.db.get("profiles", list.profileId);
    const wishes = await ctx.db
      .query("wishes")
      .withIndex("by_list_and_order", (q) => q.eq("listId", list._id))
      .collect();
    const shares = await ctx.db
      .query("shares")
      .withIndex("by_list_and_state", (q) => q.eq("listId", list._id))
      .collect();
    const titles = new Map<string, string>(wishes.map(({ _id, title }) => [_id, title]));
    return {
      title: list.title,
      for: profile!.displayName,
      state: list.state,
      date: list.occasionDate,
      theme: list.theme ?? DEFAULT_THEME,
      cover: list.cover?.id ?? null,
      currency: list.currency,
      startedAt: day(list._creationTime),
      closedAt: list.closedAt && day(list.closedAt),
      ideas: await Promise.all(wishes.map((wish) => describeIdea(ctx, wish))),
      links: await Promise.all(shares.map((share) => describeLink(ctx, share, titles))),
      undecidedLinks: await undecided(ctx, list),
    };
  },
});

async function describeIdea(ctx: QueryCtx, wish: Doc<"wishes">) {
  const options = await optionsOf(ctx, wish._id);
  return {
    title: wish.title,
    type: wish.kind,
    note: wish.note,
    mostWanted: wish.mostWanted,
    forHowMany: wish.copies ?? 1,
    picture: wish.picture?.id ?? null,
    details: Object.fromEntries(wish.terms.map(({ name, text }) => [name, text])),
    tags: wish.tags,
    options: options.map(({ label, price, offers }) => ({
      name: label,
      price: amount(price),
      shops: offers.map((offer) => ({
        address: offer.url,
        price: amount(offer.price),
        priceSeenAt: offer.seenAt === undefined ? null : day(offer.seenAt),
      })),
    })),
    addedAt: day(wish._creationTime),
    /** We keep these for guests who chose one before it was removed. */
    removed: wish.state === "withdrawn",
  };
}

async function describeLink(ctx: QueryCtx, share: Doc<"shares">, titles: Map<string, string>) {
  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id))
    .collect();
  const shown = selections.filter(({ optionIds }) => optionIds.length > 0);
  return {
    name: share.label,
    for: share.role,
    greeting: share.greeting,
    language: share.language ?? null,
    highestPrice: amount(share.cap ?? null),
    expiresAt: share.expiresAt && day(share.expiresAt),
    showsNewIdeas: share.follows ?? false,
    turnedOff: share.state === "revoked",
    ideas: shown.flatMap(({ wishId }) => titles.get(wishId) ?? []),
    createdAt: day(share._creationTime),
  };
}

/** What was pasted and still waits for a decision, exactly as it was pasted. */
async function undecided(ctx: QueryCtx, list: Doc<"lists">): Promise<string[]> {
  const batches = await ctx.db
    .query("batches")
    .withIndex("by_list_and_done", (q) => q.eq("listId", list._id).eq("done", false))
    .collect();
  const texts = batches.map(async ({ _id, rest }) => {
    const rows = await ctx.db
      .query("batchRows")
      .withIndex("by_batch_and_position", (q) => q.eq("batchId", _id))
      .take(LIMITS.rowsPerBatch);
    const waiting = [...rows.filter((row) => !isDecided(row)), ...readPaste(rest)];
    return waiting.map(({ text }) => text);
  });
  return (await Promise.all(texts)).flat();
}
