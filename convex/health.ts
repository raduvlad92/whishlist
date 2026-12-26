import { v } from "convex/values";
import type { Attention } from "../shared/health.ts";
import { KEPT_AFTER_CLOSING } from "../shared/lists.ts";
import type { ShopId } from "../shared/shops.ts";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { isPaused } from "./lib/pauses.ts";
import { shopsOn } from "./lib/shopPages.ts";
import { countRecent, PER_DAY } from "./mail/outbox.ts";

/** What somebody has to look into. See shared/health.ts. */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Within an hour. Fewer can be somebody's bad connection. */
const TOO_MANY_FAILURES = 5;
/** Within a day. A single one is usually a mistyped address. */
const TOO_MANY_REFUSALS = 3;
/** By then, more than an hour has passed. */
const TOO_MANY_ATTEMPTS = 4;
/** Of one shop within a day, if no more than that could be read. A few are always gone. */
const TOO_MANY_PAGES = 5;
/** Counting more would not change the answer much. */
const ENOUGH_PAGES = 100;

export const attention = internalQuery({
  args: { now: v.number() },
  handler: (ctx, { now }) => findAttention(ctx, now),
});

export async function findAttention(ctx: QueryCtx, now: number): Promise<Attention[]> {
  const found = await Promise.all(
    Object.entries(checks).map(async ([name, isWrong]) =>
      (await isWrong(ctx, now)) ? [name as Attention] : [],
    ),
  );
  return found.flat();
}

const checks: Record<Attention, (ctx: QueryCtx, now: number) => Promise<boolean>> = {
  allocation: (ctx) => hasFault(ctx, "allocation"),
  exposure: (ctx) => hasFault(ctx, "exposure"),

  paused: async () => isPaused("everything"),

  open_report: async (ctx) => {
    const report = await ctx.db
      .query("reports")
      .withIndex("by_resolution_and_last", (q) => q.eq("resolution", null))
      .first();
    return report !== null;
  },

  guest_errors: async (ctx, now) => {
    const recent = await ctx.db
      .query("failures")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", now - HOUR))
      .take(TOO_MANY_FAILURES);
    return recent.length === TOO_MANY_FAILURES;
  },

  overdue_jobs: async (ctx, now) => {
    const runs = await ctx.db.query("jobRuns").collect();
    const isOverdue = runs.some(
      ({ startedAt, finishedAt }) =>
        startedAt < now - HOUR && (finishedAt ?? 0) < now - DAY - 2 * HOUR,
    );
    // This one has a part of its own for each list, which can fail without the others.
    const unforgotten = await ctx.db
      .query("lists")
      .withIndex("by_guests_forgotten_and_closed", (q) =>
        q
          .eq("guestsForgotten", undefined)
          .gt("closedAt", 0)
          .lt("closedAt", now - KEPT_AFTER_CLOSING - 2 * DAY),
      )
      .first();
    return isOverdue || unforgotten !== null;
  },

  deletion_stuck: async (ctx, now) => {
    const removal = await ctx.db
      .query("deletionLedger")
      .withIndex("by_erased", (q) => q.eq("erasedAt", null))
      .filter((q) => q.lt(q.field("requestedAt"), now - 2 * DAY))
      .first();
    return removal !== null;
  },

  // They may still come back and finish it. After 30 days it has to be gone either way.
  sign_in_left: async (ctx, now) => {
    const removal = await ctx.db
      .query("deletionLedger")
      .withIndex("by_receipt", (q) => q.gt("receipt", null))
      .filter((q) => q.lt(q.field("requestedAt"), now - 14 * DAY))
      .first();
    return removal !== null;
  },

  mail_failing: isMailFailing,

  shops_failing: async (ctx, now) => {
    const recent = (shop: ShopId, state: "read" | "failed") =>
      ctx.db
        .query("lookups")
        .withIndex("by_shop_and_state", (q) =>
          q
            .eq("shop", shop)
            .eq("state", state)
            .gt("_creationTime", now - DAY),
        )
        .take(ENOUGH_PAGES);
    for (const shop of shopsOn()) {
      const failed = (await recent(shop, "failed")).length;
      if (failed >= TOO_MANY_PAGES && failed >= (await recent(shop, "read")).length) return true;
    }
    return false;
  },
};

async function isMailFailing(ctx: QueryCtx, now: number): Promise<boolean> {
  const recent = (state: "waiting" | "failed") =>
    ctx.db
      .query("outbox")
      .withIndex("by_state", (q) => q.eq("state", state).gt("_creationTime", now - DAY));
  const stuck = await recent("waiting")
    .filter((q) =>
      q.and(
        q.gte(q.field("attempts"), TOO_MANY_ATTEMPTS),
        // Whoever switched emails off knows that.
        q.neq(q.field("problem"), "held_back"),
      ),
    )
    .first();
  const failed = await recent("failed").take(TOO_MANY_REFUSALS);
  if (stuck || failed.length === TOO_MANY_REFUSALS) return true;
  return (await countRecent(ctx, PER_DAY)) === PER_DAY;
}

async function hasFault(ctx: QueryCtx, fault: "allocation" | "exposure"): Promise<boolean> {
  const slot = await ctx.db
    .query("wishSlots")
    .withIndex("by_fault", (q) => q.eq("fault", fault))
    .first();
  return slot !== null;
}

/** Keeps that a guest got no answer. Never what they asked for, or who they are. */
export const recordFailure = internalMutation({
  args: { requestId: v.string(), route: v.string() },
  handler: async (ctx, failure): Promise<null> => {
    await ctx.db.insert("failures", failure);
    return null;
  },
});
