import { v } from "convex/values";
import { nextState } from "../../shared/commitments.ts";
import type { ConflictCode, Receipt } from "../../shared/contracts.ts";
import { internalMutation, internalQuery } from "../_generated/server";
import { freeSlot } from "../lib/slots.ts";
import { findSession, openReceipt } from "./access.ts";

const MAX_RECEIPTS = 100;

/** Gifts this browser has taken on, newest first. Works even after their links were turned off. */
export const mine = internalQuery({
  args: { sessionDigest: v.string(), now: v.number() },
  handler: async (ctx, { sessionDigest, now }): Promise<Receipt[]> => {
    const session = await findSession(ctx, sessionDigest, now);
    if (!session) return [];
    const grants = await ctx.db
      .query("receiptGrants")
      .withIndex("by_session", (q) => q.eq("sessionId", session._id))
      .order("desc")
      .take(MAX_RECEIPTS);
    const receipts = await Promise.all(
      grants.map(({ commitmentId }) => openReceipt(ctx, session, commitmentId, now)),
    );
    return receipts.filter((receipt) => receipt !== null).filter(({ state }) => state !== "released");
  },
});

export type ChangeResult =
  | { outcome: "changed"; receipt: Receipt }
  | { outcome: "conflict"; code: ConflictCode }
  | { outcome: "unavailable" };

const unavailable: ChangeResult = { outcome: "unavailable" };
const conflict = (code: ConflictCode): ChangeResult => ({ outcome: "conflict", code });

/** Confirms, undoes or releases one gift. Only the receipt gives permission, never a list link. */
export const change = internalMutation({
  args: {
    sessionDigest: v.string(),
    receiptId: v.string(),
    action: v.union(v.literal("confirm"), v.literal("undo"), v.literal("release")),
    revision: v.number(),
    requestKey: v.string(),
  },
  handler: async (ctx, args): Promise<ChangeResult> => {
    const now = Date.now();
    const session = await findSession(ctx, args.sessionDigest, now);
    const commitmentId = ctx.db.normalizeId("commitments", args.receiptId);
    if (!session || !commitmentId) return unavailable;
    const receipt = await openReceipt(ctx, session, commitmentId, now);
    if (!receipt) return unavailable;

    const payload = JSON.stringify([args.action, args.receiptId, args.revision]);
    const earlier = await ctx.db
      .query("operations")
      .withIndex("by_session_and_key", (q) =>
        q.eq("sessionId", session._id).eq("requestKey", args.requestKey),
      )
      .unique();
    if (earlier) {
      return earlier.payload === payload
        ? { outcome: "changed", receipt }
        : conflict("request_key_reused");
    }

    if (receipt.readOnly) return conflict("read_only");
    const state = nextState(receipt.state, args.action);
    if (!state || receipt.revision !== args.revision) return conflict("receipt_changed");

    const revision = receipt.revision + 1;
    const commitment = await ctx.db.get("commitments", commitmentId);
    await ctx.db.patch("commitments", commitmentId, { state, revision });
    await ctx.db.insert("operations", {
      sessionId: session._id,
      requestKey: args.requestKey,
      payload,
      commitmentId,
    });
    // Other guests see "covered" for a bought gift and a reserved one alike, so only a release is
    // news to them. Telling them about the rest would give away that something happened.
    if (state === "released") await freeSlot(ctx, commitment!.wishId, commitmentId);
    return { outcome: "changed", receipt: { ...receipt, state, revision } };
  },
});
