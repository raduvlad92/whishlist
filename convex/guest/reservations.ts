import { v } from "convex/values";
import type { ConflictCode, Receipt } from "../../shared/contracts.ts";
import { publicKind } from "../../shared/kinds.ts";
import { internalMutation } from "../_generated/server";
import { announceAvailability } from "../lib/shares.ts";
import { getSlot } from "../lib/slots.ts";
import {
  findSession,
  openReceipt,
  openShare,
  RECEIPT_GRANT_LIFETIME,
  toReceipt,
} from "./access.ts";

export type ReserveResult =
  | { outcome: "reserved"; receipt: Receipt; sessionExpiresAt: number }
  | { outcome: "conflict"; code: ConflictCode }
  | { outcome: "unavailable" };

const unavailable: ReserveResult = { outcome: "unavailable" };
const conflict = (code: ConflictCode): ReserveResult => ({ outcome: "conflict", code });

/**
 * The one place a gift can be taken.
 *
 * All competing attempts read and write the same `wishSlots` row, whatever link or option they
 * came through. Convex runs conflicting mutations one after the other, so every attempt after
 * the first finds the slot taken. Attempts that lose write nothing, and an attempt that wins
 * writes only to rows that belong to it or to this wish's links.
 */
export const reserve = internalMutation({
  args: {
    sessionDigest: v.string(),
    publicId: v.string(),
    wishId: v.string(),
    optionId: v.string(),
    view: v.string(),
    requestKey: v.string(),
  },
  handler: async (ctx, args): Promise<ReserveResult> => {
    const now = Date.now();
    const session = await findSession(ctx, args.sessionDigest, now);
    if (!session) return unavailable;

    // A retry comes first and is authorised by its receipt, not by the link. The link may have
    // been revoked since, and the guest still needs to learn that their reservation went through.
    const payload = JSON.stringify([args.publicId, args.wishId, args.optionId]);
    const earlier = await ctx.db
      .query("operations")
      .withIndex("by_session_and_key", (q) =>
        q.eq("sessionId", session._id).eq("requestKey", args.requestKey),
      )
      .unique();
    if (earlier) {
      if (earlier.payload !== payload) return conflict("request_key_reused");
      const receipt = await openReceipt(ctx, session, earlier.commitmentId, now);
      return receipt
        ? { outcome: "reserved", receipt, sessionExpiresAt: session.expiresAt }
        : unavailable;
    }

    const open = await openShare(ctx, session, args.publicId, now);
    if (!open || open.share.role !== "guest") return unavailable;

    const wishId = ctx.db.normalizeId("wishes", args.wishId);
    const optionId = ctx.db.normalizeId("options", args.optionId);
    if (!wishId || !optionId) return unavailable;

    const selection = await ctx.db
      .query("shareSelections")
      .withIndex("by_share_and_wish", (q) => q.eq("shareId", open.share._id).eq("wishId", wishId))
      .unique();
    if (!selection) return unavailable;
    if (selection.view !== args.view) return conflict("changed");
    if (!selection.optionIds.includes(optionId)) return unavailable;

    const wish = await ctx.db.get("wishes", wishId);
    const option = await ctx.db.get("options", optionId);
    if (!wish || !option) return unavailable;

    const slot = await getSlot(ctx, wishId);
    if (slot.commitmentId) {
      const own = await openReceipt(ctx, session, slot.commitmentId, now);
      return conflict(own ? "already_yours" : "already_reserved");
    }

    const snapshot = {
      wishTitle: wish.title,
      optionLabel: option.label,
      price: option.price,
      kind: publicKind(wish.kind),
      terms: wish.terms,
      offers: option.offers.filter(({ id }) => selection.offerIds.includes(id)),
      listTitle: open.list.title,
    };
    const commitmentId = await ctx.db.insert("commitments", {
      wishId,
      optionId,
      shareId: open.share._id,
      state: "reserved",
      revision: 1,
      snapshot,
    });
    await ctx.db.patch("wishSlots", slot._id, { commitmentId });
    await ctx.db.insert("operations", {
      sessionId: session._id,
      requestKey: args.requestKey,
      payload,
      commitmentId,
    });
    const expiresAt = now + RECEIPT_GRANT_LIFETIME;
    await ctx.db.insert("receiptGrants", { sessionId: session._id, commitmentId, expiresAt });
    await ctx.db.patch("guestSessions", session._id, { expiresAt });
    await announceAvailability(ctx, wishId);

    const commitment = await ctx.db.get("commitments", commitmentId);
    return {
      outcome: "reserved",
      receipt: toReceipt(commitment!, { readOnly: false, withdrawn: false }, true),
      sessionExpiresAt: expiresAt,
    };
  },
});
