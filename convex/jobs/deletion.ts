import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { discard } from "../lib/pictures.ts";
import { findRemoval } from "../lib/removals.ts";
import { newOpaqueValue } from "../lib/shares.ts";
import { deleteBatch, dropAccess } from "./retention.ts";

/**
 * Deletes an account with everything in it. Access ends at once, in a single transaction. The data
 * goes afterwards, in as many small steps as it takes. The ledger says what is still left to do.
 */

/** Ends all access and starts deleting. Repeating it changes nothing. */
export const begin = internalMutation({
  args: { tokenIdentifier: v.string() },
  handler: async (ctx, { tokenIdentifier }): Promise<null> => {
    const account = await findAccount(ctx, tokenIdentifier);
    if (!account) {
      if (await findRemoval(ctx, tokenIdentifier)) return null;
      throw new Error("No account");
    }
    await ctx.db.insert("deletionLedger", {
      tokenIdentifier,
      accountId: account._id,
      requestedAt: Date.now(),
      erasedAt: null,
      receipt: newOpaqueValue(),
    });
    await cutOff(ctx, account);
    return null;
  },
});

const findAccount = (ctx: MutationCtx, tokenIdentifier: string) =>
  ctx.db
    .query("accounts")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();

async function cutOff(ctx: MutationCtx, { _id: accountId }: Doc<"accounts">): Promise<void> {
  // From now on, nobody can sign in to it.
  await ctx.db.patch("accounts", accountId, { tokenIdentifier: `deleted|${newOpaqueValue()}` });
  const lists = await ctx.db
    .query("lists")
    .withIndex("by_account_and_state", (q) => q.eq("accountId", accountId))
    .collect();
  // As if each had been closed so long ago that guests can't look anything up any more.
  for (const { _id } of lists) await ctx.db.patch("lists", _id, { state: "closed", closedAt: 0 });
  await ctx.scheduler.runAfter(0, internal.jobs.deletion.erase, { accountId });
}

/** One step. Each of them asks for the next one, until nothing is left. */
export const erase = internalMutation({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, { accountId }): Promise<void> => {
    if (await eraseSome(ctx, accountId)) {
      await ctx.scheduler.runAfter(0, internal.jobs.deletion.erase, { accountId });
      return;
    }
    if (await ctx.db.get("accounts", accountId)) await ctx.db.delete("accounts", accountId);
    // Whoever deletes their files calls this again afterwards.
    if (await hasPictures(ctx, accountId)) return;
    const removals = await ctx.db
      .query("deletionLedger")
      .withIndex("by_account", (q) => q.eq("accountId", accountId))
      .collect();
    for (const { _id } of removals) {
      await ctx.db.patch("deletionLedger", _id, { erasedAt: Date.now() });
    }
  },
});

async function hasPictures(ctx: MutationCtx, accountId: Id<"accounts">): Promise<boolean> {
  const picture = await ctx.db
    .query("pictures")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .first();
  return picture !== null;
}

/** Goes on with whatever stopped half-way. Called by the clock, see convex/crons.ts. */
export const resume = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const removals = await ctx.db
      .query("deletionLedger")
      .withIndex("by_erased", (q) => q.eq("erasedAt", null))
      .take(STEP);
    for (const { accountId } of removals) {
      await ctx.scheduler.runAfter(0, internal.jobs.deletion.erase, { accountId });
    }
  },
});

/**
 * For after a backup was restored, before anyone can use it: deletes again whatever the backup
 * brought back. See docs/deployment.md.
 */
export const reapply = internalMutation({
  args: {},
  handler: async (ctx): Promise<number> => {
    let count = 0;
    for await (const removal of ctx.db.query("deletionLedger")) {
      const { _id, tokenIdentifier, accountId } = removal;
      const account =
        (await findAccount(ctx, tokenIdentifier)) ??
        // The backup is from while it was being deleted.
        (await ctx.db.get("accounts", accountId));
      if (!account) continue;
      await ctx.db.patch("deletionLedger", _id, { accountId: account._id, erasedAt: null });
      await cutOff(ctx, account);
      count++;
    }
    return count;
  },
});

/** Rows of one kind in one step. */
const STEP = 100;
/** Ideas in one step. Each can have options, links and people who chose it. */
const IDEAS = 10;

/** Answers whether there was anything left. */
async function eraseSome(ctx: MutationCtx, accountId: Id<"accounts">): Promise<boolean> {
  const list = await ctx.db
    .query("lists")
    .withIndex("by_account_and_state", (q) => q.eq("accountId", accountId))
    .first();
  if (list) {
    await eraseFrom(ctx, list._id);
    return true;
  }
  const ideas = await ctx.db
    .query("privateIdeas")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(STEP);
  for (const { _id } of ideas) await ctx.db.delete("privateIdeas", _id);
  const profiles = await ctx.db
    .query("profiles")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(STEP);
  for (const { _id } of profiles) await ctx.db.delete("profiles", _id);
  const sessions = await ctx.db
    .query("ownerSessions")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(STEP);
  for (const { _id: ownerSessionId } of sessions) {
    const reveals = await ctx.db
      .query("reveals")
      .withIndex("by_owner_session_and_list", (q) => q.eq("ownerSessionId", ownerSessionId))
      .collect();
    for (const { _id } of reveals) await ctx.db.delete("reveals", _id);
    await ctx.db.delete("ownerSessions", ownerSessionId);
  }
  const lookups = await ctx.db
    .query("lookups")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(STEP);
  for (const { _id } of lookups) await ctx.db.delete("lookups", _id);
  const translations = await ctx.db
    .query("translations")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(STEP);
  for (const { _id } of translations) await ctx.db.delete("translations", _id);
  const counts = await ctx.db
    .query("translationCounts")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .take(STEP);
  for (const { _id } of counts) await ctx.db.delete("translationCounts", _id);
  // These have files, which have to go first. See convex/jobs/pictures.ts.
  const pictures = await ctx.db
    .query("pictures")
    .withIndex("by_account", (q) => q.eq("accountId", accountId))
    .filter((q) => q.or(q.eq(q.field("state"), "ready"), q.eq(q.field("state"), "used")))
    .take(STEP);
  for (const { _id } of pictures) await discard(ctx, _id);
  const rows = [ideas, profiles, sessions, lookups, translations, counts, pictures];
  return rows.some((some) => some.length > 0);
}

/** Takes something off a list, and the list itself once it is empty. */
async function eraseFrom(ctx: MutationCtx, listId: Id<"lists">): Promise<void> {
  const wishes = await ctx.db
    .query("wishes")
    .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
    .take(IDEAS);
  for (const { _id } of wishes) await eraseWish(ctx, _id);
  if (wishes.length > 0) return;
  const share = await ctx.db
    .query("shares")
    .withIndex("by_list_and_state", (q) => q.eq("listId", listId))
    .first();
  if (share) return eraseShare(ctx, share._id);
  const batches = await ctx.db
    .query("batches")
    .withIndex("by_list_and_done", (q) => q.eq("listId", listId))
    .take(IDEAS);
  for (const { _id } of batches) await deleteBatch(ctx, _id);
  if (batches.length === 0) await ctx.db.delete("lists", listId);
}

async function eraseWish(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  const commitments = await ctx.db
    .query("commitments")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .take(STEP);
  for (const { _id } of commitments) {
    await dropAccess(ctx, _id);
    await ctx.db.delete("commitments", _id);
  }
  // There may be more of them, for the next step.
  if (commitments.length === STEP) return;
  const options = await ctx.db
    .query("options")
    .withIndex("by_wish_and_order", (q) => q.eq("wishId", wishId))
    .collect();
  const slots = await ctx.db
    .query("wishSlots")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  for (const { _id } of options) await ctx.db.delete("options", _id);
  for (const { _id } of slots) await ctx.db.delete("wishSlots", _id);
  for (const { _id } of selections) await ctx.db.delete("shareSelections", _id);
  await ctx.db.delete("wishes", wishId);
}

async function eraseShare(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  const grants = await ctx.db
    .query("shareGrants")
    .withIndex("by_share", (q) => q.eq("shareId", shareId))
    .take(STEP);
  const markers = await ctx.db
    .query("shareMarkers")
    .withIndex("by_share_and_commit", (q) => q.eq("shareId", shareId))
    .take(STEP);
  for (const { _id } of grants) await ctx.db.delete("shareGrants", _id);
  for (const { _id } of markers) await ctx.db.delete("shareMarkers", _id);
  if (grants.length === STEP || markers.length === STEP) return;
  const secrets = await ctx.db
    .query("shareSecrets")
    .withIndex("by_share", (q) => q.eq("shareId", shareId))
    .collect();
  const reports = await ctx.db
    .query("reports")
    .withIndex("by_share_and_resolution", (q) => q.eq("shareId", shareId))
    .collect();
  for (const { _id } of secrets) await ctx.db.delete("shareSecrets", _id);
  for (const { _id } of reports) await ctx.db.delete("reports", _id);
  await ctx.db.delete("shares", shareId);
}
