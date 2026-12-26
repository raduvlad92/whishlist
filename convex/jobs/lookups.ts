import { v } from "convex/values";
import { titleFromLink } from "../../shared/paste.ts";
import { isDecided } from "../../shared/pasteReview.ts";
import type { Product } from "../../shared/productPage.ts";
import { type ProductPage, productPage } from "../../shared/shops.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalAction,
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { readPage, type Reading, REFUSALS, shopsOn } from "../lib/shopPages.ts";
import { price, shopId } from "../lib/validators.ts";

/**
 * Looks at the shop's page for pasted links, so that nobody has to type what is written there. A
 * row points to its lookup for as long as it waits. Whoever edits it first keeps what they typed.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** At the same time. Few enough that no shop would notice us. */
const PER_SHOP = 2;
const PER_BATCH = 4;
/** Longer than an attempt can take. After that, it must have been lost. */
const LEASE = 30_000;
/** How long to wait after each attempt but the last one. */
const WAITS = [5_000, 20_000];
/** How many are considered at once. One slow shop with more than that would hold up the others. */
const AHEAD = 200;

/** Asks for the pages behind some rows of one batch. Links to other shops stay as they are. */
export async function lookUp(
  ctx: MutationCtx,
  { accountId }: Doc<"lists">,
  rows: Doc<"batchRows">[],
): Promise<void> {
  const shops = shopsOn();
  const pages = new Map<string, { page: ProductPage; rows: Doc<"batchRows">[] }>();
  for (const row of rows) {
    const page = productPage(row.url);
    if (!page || !shops.includes(page.shop)) continue;
    const known = pages.get(page.address);
    if (known) known.rows.push(row);
    else pages.set(page.address, { page, rows: [row] });
  }
  if (pages.size === 0) return;

  const now = Date.now();
  const recent = await ctx.db
    .query("lookups")
    .withIndex("by_account", (q) => q.eq("accountId", accountId).gt("_creationTime", now - DAY))
    .take(LIMITS.lookupsPerDay);
  const room = LIMITS.lookupsPerDay - recent.length;
  for (const [index, { page, rows }] of [...pages.values()].entries()) {
    if (index >= room) {
      for (const { _id } of rows) await ctx.db.patch("batchRows", _id, { shopProblem: "limit" });
      continue;
    }
    const lookupId = await ctx.db.insert("lookups", {
      batchId: rows[0]!.batchId,
      accountId,
      ...page,
      state: "waiting",
      attempts: 0,
      dueAt: now,
      problem: null,
    });
    const waiting = { lookupId, shopProblem: undefined };
    for (const { _id } of rows) await ctx.db.patch("batchRows", _id, waiting);
  }
  await ctx.scheduler.runAfter(0, internal.jobs.lookups.dispatch, {});
}

const inState = (ctx: QueryCtx, state: Doc<"lookups">["state"], until = Infinity) =>
  ctx.db
    .query("lookups")
    .withIndex("by_state_and_due", (q) => q.eq("state", state).lte("dueAt", until));

/**
 * Starts as many as there is room for. Called whenever something could have changed: there is a new
 * one, one is done, it is time for another attempt, or an attempt should be over by now.
 */
export const dispatch = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const now = Date.now();
    for (const lost of await inState(ctx, "running", now).collect()) {
      await tryLater(ctx, lost, "no_answer");
    }
    const running = await inState(ctx, "running").collect();
    const isBusy = ({ shop, batchId }: Doc<"lookups">) =>
      running.filter((other) => other.shop === shop).length >= PER_SHOP ||
      running.filter((other) => other.batchId === batchId).length >= PER_BATCH;
    const shops = shopsOn();
    for (const lookup of await inState(ctx, "waiting", now).take(AHEAD)) {
      if (isBusy(lookup)) continue;
      if (!shops.includes(lookup.shop) || !(await isWanted(ctx, lookup))) {
        await settle(ctx, lookup, { state: "dropped", problem: null });
        continue;
      }
      const { _id: id, shop, address } = lookup;
      if (await refusedUs(ctx, shop, now)) {
        await settle(ctx, lookup, { state: "failed", problem: "not_asked" });
        continue;
      }
      const attempts = lookup.attempts + 1;
      await ctx.db.patch("lookups", id, { state: "running", attempts, dueAt: now + LEASE });
      running.push(lookup);
      const attempt = { id, attempt: attempts, page: { shop, address } };
      await ctx.scheduler.runAfter(0, internal.jobs.lookups.read, attempt);
      await ctx.scheduler.runAfter(LEASE, internal.jobs.lookups.dispatch, {});
    }
  },
});

/** A shop that turned one of us away is left alone for an hour. */
async function refusedUs(ctx: QueryCtx, shop: Doc<"lookups">["shop"], now: number) {
  const refusal = await ctx.db
    .query("lookups")
    .withIndex("by_shop_and_state", (q) =>
      q
        .eq("shop", shop)
        .eq("state", "failed")
        .gt("_creationTime", now - HOUR),
    )
    .filter((q) => q.or(...REFUSALS.map((problem) => q.eq(q.field("problem"), problem))))
    .first();
  return refusal !== null;
}

async function waitingRows(ctx: QueryCtx, { _id, batchId }: Doc<"lookups">) {
  const rows = await ctx.db
    .query("batchRows")
    .withIndex("by_batch_and_position", (q) => q.eq("batchId", batchId))
    .take(LIMITS.rowsPerBatch);
  return rows.filter(({ lookupId }) => lookupId === _id);
}

/** Not if the organiser decided about it in the meantime, or closed the list. */
async function isWanted(ctx: QueryCtx, lookup: Doc<"lookups">): Promise<boolean> {
  const batch = await ctx.db.get("batches", lookup.batchId);
  const rows = await waitingRows(ctx, lookup);
  return batch?.done === false && rows.some((row) => !isDecided(row));
}

const page = v.object({ shop: shopId, address: v.string() });

export const read = internalAction({
  args: { id: v.id("lookups"), attempt: v.number(), page },
  handler: async (ctx, { page, ...which }): Promise<void> => {
    const reading = await readPage(page);
    await ctx.runMutation(internal.jobs.lookups.finish, { ...which, reading });
  },
});

export const finish = internalMutation({
  args: {
    id: v.id("lookups"),
    attempt: v.number(),
    reading: v.object({
      product: v.union(
        v.object({
          title: v.string(),
          price: v.union(price, v.null()),
          hasSeveralPrices: v.boolean(),
        }),
        v.null(),
      ),
      problem: v.union(v.string(), v.null()),
      canPass: v.boolean(),
    }),
  },
  handler: async (ctx, { id, attempt, reading }): Promise<void> => {
    const lookup = await ctx.db.get("lookups", id);
    // Too late: this attempt was given up, or everything was deleted.
    if (lookup?.state !== "running" || lookup.attempts !== attempt) return;
    const { product, problem, canPass } = reading;
    if (product) await settle(ctx, lookup, { state: "read", problem: null }, product);
    else if (canPass) await tryLater(ctx, lookup, problem);
    else await settle(ctx, lookup, { state: "failed", problem });
    await ctx.scheduler.runAfter(0, internal.jobs.lookups.dispatch, {});
  },
});

async function tryLater(
  ctx: MutationCtx,
  lookup: Doc<"lookups">,
  problem: string | null,
): Promise<void> {
  const wait = WAITS[lookup.attempts - 1];
  if (wait === undefined) return settle(ctx, lookup, { state: "failed", problem });
  await ctx.db.patch("lookups", lookup._id, {
    state: "waiting",
    dueAt: Date.now() + wait,
    problem,
  });
  await ctx.scheduler.runAfter(wait, internal.jobs.lookups.dispatch, {});
}

type End = { state: "read" | "failed" | "dropped"; problem: string | null };

/** From here on, nothing waits for it any more. */
async function settle(
  ctx: MutationCtx,
  lookup: Doc<"lookups">,
  end: End,
  product: Product | null = null,
): Promise<void> {
  const { shop, attempts } = lookup;
  if (end.problem)
    console.error(JSON.stringify({ event: "page_not_read", shop, attempts, ...end }));
  await ctx.db.patch("lookups", lookup._id, end);
  for (const row of await waitingRows(ctx, lookup)) {
    const found = row.wishId === null ? (product ? newsFor(row, product) : failed(end)) : {};
    await ctx.db.patch("batchRows", row._id, { lookupId: undefined, ...found });
  }
}

const failed = ({ state }: End) =>
  state === "failed" ? { shopProblem: "unreadable" as const } : {};

/** Fills in what is missing. What the organiser wrote beside the link is better than any name. */
function newsFor(row: Doc<"batchRows">, { title, price, hasSeveralPrices }: Product) {
  const isNamed = row.title !== "" && row.title !== titleFromLink(row.url);
  const missing = hasSeveralPrices ? ("several_prices" as const) : ("no_price" as const);
  return {
    title: isNamed ? row.title : title,
    ...(row.price === null && (price ? { price, seenAt: Date.now() } : { shopProblem: missing })),
  };
}

/** Rows of a batch that is about to be deleted. */
export async function deleteLookups(ctx: MutationCtx, batchId: Id<"batches">): Promise<void> {
  const lookups = await ctx.db
    .query("lookups")
    .withIndex("by_batch", (q) => q.eq("batchId", batchId))
    .collect();
  for (const { _id } of lookups) await ctx.db.delete("lookups", _id);
}

/** To try a shop before it is switched on, see docs/shops.md. Keeps nothing. */
export const check = internalAction({
  args: { link: v.string() },
  handler: async (_, { link }): Promise<Reading | null> => {
    const page = productPage(link);
    return page && readPage(page);
  },
});
