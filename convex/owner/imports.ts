import { v } from "convex/values";
import { readPaste } from "../../shared/paste.ts";
import { assess, isDecided } from "../../shared/pasteReview.ts";
import { parseShopLink } from "../../shared/shopLink.ts";
import { LIMITS, pastedRow, pastedText, type WishInput, wishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type MutationCtx, query, type QueryCtx } from "../_generated/server";
import { lookUp } from "../jobs/lookups.ts";
import { looksAtShops } from "../lib/shopPages.ts";
import { price } from "../lib/validators.ts";
import {
  insertWish,
  listedWishes,
  optionsOf,
  saveOptions,
  showInFollowing,
} from "../lib/wishes.ts";
import { findOwnList, requireEditableList } from "./account.ts";
import { check, draftKeyInput, refuse, refuseMore } from "./input.ts";
import { release } from "./pictures.ts";

/**
 * Pasted links wait here until the organiser has decided about each of them. Nothing in a batch is
 * visible to anyone else, and what it adds to the list is as private as any other new idea.
 */

type Owned = { batch: Doc<"batches">; list: Doc<"lists"> };

async function requireBatch(ctx: QueryCtx, batchId: string): Promise<Owned> {
  const id = ctx.db.normalizeId("batches", batchId);
  const batch = id && (await ctx.db.get("batches", id));
  if (!batch) throw refuse("not_found");
  return { batch, list: await requireEditableList(ctx, batch.listId) };
}

async function requireRow(ctx: QueryCtx, rowId: string): Promise<Owned & { row: Doc<"batchRows"> }> {
  const id = ctx.db.normalizeId("batchRows", rowId);
  const row = id && (await ctx.db.get("batchRows", id));
  if (!row) throw refuse("not_found");
  return { row, ...(await requireBatch(ctx, row.batchId)) };
}

function rowsOf(ctx: QueryCtx, batchId: Id<"batches">): Promise<Doc<"batchRows">[]> {
  return ctx.db
    .query("batchRows")
    .withIndex("by_batch_and_position", (q) => q.eq("batchId", batchId))
    .take(LIMITS.rowsPerBatch);
}

async function ideasOn(ctx: QueryCtx, listId: Id<"lists">) {
  const wishes = await listedWishes(ctx, listId);
  return Promise.all(
    wishes.map(async ({ _id, title }) => {
      const options = await optionsOf(ctx, _id);
      return {
        id: _id,
        title,
        options: options.map(({ _id, label, offers }) => ({ id: _id, label, offers })),
      };
    }),
  );
}

export const get = query({
  args: { batchId: v.string() },
  handler: async (ctx, { batchId }) => {
    const id = ctx.db.normalizeId("batches", batchId);
    const batch = id && (await ctx.db.get("batches", id));
    const list = batch && (await findOwnList(ctx, batch.listId));
    if (!list) return null;
    const rows = await rowsOf(ctx, batch._id);
    const assessed = assess(rows, await ideasOn(ctx, list._id));
    return {
      id: batch._id,
      listId: list._id,
      /** How many more were pasted than one batch can hold. */
      waiting: readPaste(batch.rest).length,
      /** Whether the pages behind the links are looked at. */
      looksAtShops: looksAtShops(),
      rows: rows.map((row, index) => {
        const { _id: id, position, text, title, url, price } = row;
        const { note = null, picture = null, seenAt = null, shopProblem = null } = row;
        const shown = { id, position, text, title, url, price, note, picture };
        return { ...shown, seenAt, shopProblem, ...assessed[index]! };
      }),
    };
  },
});

function unfinishedBatches(ctx: QueryCtx, listId: Id<"lists">): Promise<Doc<"batches">[]> {
  return ctx.db
    .query("batches")
    .withIndex("by_list_and_done", (q) => q.eq("listId", listId).eq("done", false))
    .take(LIMITS.batchesPerList);
}

/** Batches with rows that are still undecided, so that the organiser can come back to them. */
export const unfinished = query({
  args: { listId: v.string() },
  handler: async (ctx, { listId }) => {
    const list = await findOwnList(ctx, listId);
    if (!list) return [];
    const batches = await unfinishedBatches(ctx, list._id);
    return Promise.all(
      batches.map(async ({ _id, rest }) => {
        const open = (await rowsOf(ctx, _id)).filter((row) => !isDecided(row));
        return { id: _id, waiting: open.length + readPaste(rest).length };
      }),
    );
  },
});

/** Saves pasted text as a batch. The key makes this safe to repeat. */
async function saveBatch(
  ctx: MutationCtx,
  list: Doc<"lists">,
  draftKey: string,
  text: string,
): Promise<Id<"batches">> {
  const existing = await ctx.db
    .query("batches")
    .withIndex("by_list_and_draft_key", (q) => q.eq("listId", list._id).eq("draftKey", draftKey))
    .unique();
  if (existing) return existing._id;
  const pasted = readPaste(text);
  if (pasted.length === 0) throw refuse("invalid");
  if ((await unfinishedBatches(ctx, list._id)).length >= LIMITS.batchesPerList) {
    throw refuseMore("batchesPerList");
  }
  const rest = pasted.slice(LIMITS.rowsPerBatch);
  const batchId = await ctx.db.insert("batches", {
    listId: list._id,
    draftKey: check(draftKeyInput, draftKey),
    rest: rest.map(({ text }) => text).join("\n"),
    done: false,
    touchedAt: Date.now(),
  });
  for (const [index, row] of pasted.slice(0, LIMITS.rowsPerBatch).entries()) {
    const undecided = { price: null, accepted: false, skipped: false, wishId: null };
    await ctx.db.insert("batchRows", { batchId, position: index + 1, ...row, ...undecided });
  }
  await lookUp(ctx, list, await rowsOf(ctx, batchId));
  return batchId;
}

export const start = mutation({
  args: { listId: v.string(), draftKey: v.string(), text: v.string() },
  handler: async (ctx, { listId, draftKey, text }): Promise<Id<"batches">> => {
    const list = await requireEditableList(ctx, listId);
    return saveBatch(ctx, list, draftKey, check(pastedText, text));
  },
});

/** Turns what did not fit into a batch of its own. */
export const startNext = mutation({
  args: { batchId: v.string() },
  handler: async (ctx, { batchId }): Promise<Id<"batches">> => {
    const { batch, list } = await requireBatch(ctx, batchId);
    // Closed first, so that this batch does not count towards the limit any more.
    const { rest } = batch;
    await ctx.db.patch("batches", batch._id, { rest: "" });
    await updateDone(ctx, batch._id);
    return saveBatch(ctx, list, batch._id, rest);
  },
});

/** Called after every decision, because what nobody touches for long gets deleted. */
async function updateDone(ctx: MutationCtx, batchId: Id<"batches">): Promise<void> {
  const batch = (await ctx.db.get("batches", batchId))!;
  const done = batch.rest === "" && (await rowsOf(ctx, batchId)).every(isDecided);
  await ctx.db.patch("batches", batchId, { done, touchedAt: Date.now() });
}

/** For a list that was just closed. Nobody can decide about anything on it any more. */
export async function giveUpBatches(ctx: MutationCtx, listId: Id<"lists">): Promise<void> {
  for (const { _id } of await unfinishedBatches(ctx, listId)) {
    await ctx.db.patch("batches", _id, { done: true, touchedAt: Date.now() });
  }
}

/**
 * Adds rows as ideas of their own. Whatever is no longer ready is left alone, such as a row that
 * was added a moment ago, so repeating this never adds anything twice.
 */
export const add = mutation({
  args: { batchId: v.string(), rowIds: v.array(v.string()) },
  handler: async (ctx, { batchId, rowIds }): Promise<null> => {
    const { batch, list } = await requireBatch(ctx, batchId);
    const rows = await rowsOf(ctx, batch._id);
    const ideas = await ideasOn(ctx, list._id);
    const assessed = assess(rows, ideas);
    const ready = rows.filter(
      ({ _id }, index) => rowIds.includes(_id) && assessed[index]!.status === "ready",
    );
    if (ideas.length + ready.length > LIMITS.wishesPerList) throw refuseMore("wishesPerList");
    for (const row of ready) {
      const wish = check(wishInput, {
        kind: "exact",
        title: row.title,
        note: row.note ?? null,
        mostWanted: false,
        terms: [],
        tags: [],
        options: [asOption(row, "")],
      });
      const { picture } = row;
      const wishId = await insertWish(ctx, list._id, { ...wish, ...(picture && { picture }) });
      // From now on, it belongs to the idea.
      await ctx.db.patch("batchRows", row._id, { wishId, picture: undefined });
    }
    await updateDone(ctx, batch._id);
    return null;
  },
});

const asOption = ({ url, price, seenAt }: Doc<"batchRows">, label: string) => ({
  id: null,
  label,
  price,
  offers: url ? [{ id: null, url, price: null, seenAt }] : [],
});

/**
 * Adds a row to an idea that is already on the list: as one more shop for one of its options, or
 * as an option of its own. Links that show the idea stay as they are until the organiser changes
 * them, unless they follow the list.
 */
export const join = mutation({
  args: {
    rowId: v.string(),
    wishId: v.string(),
    /** The option that this shop also sells. Null to add a different product. */
    optionId: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args): Promise<null> => {
    const { row, batch, list } = await requireRow(ctx, args.rowId);
    if (row.wishId) return null;
    const wishId = ctx.db.normalizeId("wishes", args.wishId);
    const wish = wishId && (await ctx.db.get("wishes", wishId));
    if (wish?.listId !== list._id || wish.state !== "listed") throw refuse("not_found");

    const current = (await optionsOf(ctx, wish._id)).map(({ _id, label, price, offers }) => {
      return { id: _id, label, price, offers };
    });
    // The form has one currency per idea. With two of them, it would relabel an amount.
    const prices = current.flatMap(({ price, offers }) => [price, ...offers.map((o) => o.price)]);
    const other = prices.find((known) => known && known.currency !== row.price?.currency);
    if (row.price && other) throw refuse("other_currency");

    // The other types are not about one product, so there is nothing to be an alternative to.
    const isProduct = wish.kind === "exact" || wish.kind === "any_one";
    if (!args.optionId && !isProduct) throw refuse("invalid");
    const joined = args.optionId
      ? { kind: wish.kind, options: withShop(current, args.optionId, row) }
      : { kind: "any_one", options: withOption(current, wish, row) };
    const { title, note, mostWanted, terms, tags } = wish;
    const copies = joined.kind === wish.kind ? wish.copies : undefined;
    const edited = { title, note, mostWanted, terms, tags, copies, ...joined };
    const { options, ...fields } = check(wishInput, edited);
    await ctx.db.patch("wishes", wish._id, { ...fields, revision: wish.revision + 1 });
    await showInFollowing(ctx, wish._id, await saveOptions(ctx, wish._id, options));
    await ctx.db.patch("batchRows", row._id, { wishId: wish._id, skipped: false });
    await updateDone(ctx, batch._id);
    return null;
  },
});

type Option = WishInput["options"][number];

function withShop(options: Option[], optionId: string, row: Doc<"batchRows">): Option[] {
  const option = options.find(({ id }) => id === optionId);
  if (!option) throw refuse("not_found");
  if (!parseShopLink(row.url)) throw refuse("invalid");
  // Two rows may lead to the same page. The second one has nothing to add.
  if (option.offers.some(({ url }) => url === row.url)) return options;
  if (option.offers.length >= LIMITS.offersPerOption) throw refuseMore("offersPerOption");
  const isSamePrice = row.price?.amountMinor === option.price?.amountMinor;
  const shop = {
    id: null,
    url: row.url,
    price: isSamePrice ? null : row.price,
    seenAt: row.seenAt,
  };
  return options.map((other) =>
    other === option ? { ...option, offers: [...option.offers, shop] } : other,
  );
}

function withOption(options: Option[], wish: Doc<"wishes">, row: Doc<"batchRows">): Option[] {
  if (options.length >= LIMITS.optionsPerWish) throw refuseMore("optionsPerWish");
  // An idea with one option may leave it unnamed. Beside another one, it needs a name.
  const named = options.map((option) => ({ ...option, label: option.label || wish.title }));
  return [...named, asOption(row, row.title)];
}

export const edit = mutation({
  args: {
    rowId: v.string(),
    row: v.object({
      title: v.string(),
      url: v.string(),
      price: v.union(price, v.null()),
      note: v.optional(v.union(v.string(), v.null())),
    }),
  },
  handler: async (ctx, { rowId, row: input }): Promise<null> => {
    const { row, batch, list } = await requireRow(ctx, rowId);
    if (row.wishId) return null;
    const fields = check(pastedRow, input);
    const isSameLink = fields.url === row.url;
    const isSamePrice =
      fields.price?.amountMinor === row.price?.amountMinor &&
      fields.price?.currency === row.price?.currency;
    await ctx.db.patch("batchRows", row._id, {
      ...fields,
      // Saving without a link means that it is not needed. A different link is a new question.
      accepted: !fields.url || (row.accepted && isSameLink),
      skipped: false,
      // From now on it says what the organiser wants, even if the shop answers later.
      lookupId: undefined,
      shopProblem: undefined,
      seenAt: isSameLink && isSamePrice ? row.seenAt : undefined,
      // What the old link led to says nothing about the new one, and the shop can fill it in again.
      ...(!isSameLink && { picture: undefined, note: fields.note || undefined }),
    });
    if (!isSameLink) {
      if (row.picture) await release(ctx, row.picture.id);
      await lookUp(ctx, list, [(await ctx.db.get("batchRows", row._id))!]);
    }
    await updateDone(ctx, batch._id);
    return null;
  },
});

/** Looks at the shop's page once more, after that did not work. */
export const lookAgain = mutation({
  args: { rowId: v.string() },
  handler: async (ctx, { rowId }): Promise<null> => {
    const { row, list } = await requireRow(ctx, rowId);
    const { shopProblem } = row;
    if (isDecided(row) || (shopProblem !== "unreadable" && shopProblem !== "limit")) return null;
    await lookUp(ctx, list, [row]);
    return null;
  },
});

/** Keeps a row although it has no link, or looks like something that is already there. */
export const accept = mutation({
  args: { rowId: v.string() },
  handler: async (ctx, { rowId }): Promise<null> => {
    const { row, batch } = await requireRow(ctx, rowId);
    if (row.wishId) return null;
    await ctx.db.patch("batchRows", row._id, { accepted: true });
    await updateDone(ctx, batch._id);
    return null;
  },
});

export const skip = mutation({
  args: { rowId: v.string(), skipped: v.boolean() },
  handler: async (ctx, { rowId, skipped }): Promise<null> => {
    const { row, batch } = await requireRow(ctx, rowId);
    if (row.wishId) return null;
    await ctx.db.patch("batchRows", row._id, { skipped });
    await updateDone(ctx, batch._id);
    return null;
  },
});
