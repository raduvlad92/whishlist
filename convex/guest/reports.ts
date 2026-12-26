import { v } from "convex/values";
import { shopHost } from "../../shared/shopLink.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, type QueryCtx } from "../_generated/server";
import { onLink } from "../lib/shares.ts";
import { reportReason } from "../lib/validators.ts";
import { findSession, openShare } from "./access.ts";

/** Open ones for one link. More would not tell us anything new. */
const MAX_OPEN = 20;

/**
 * Keeps that something is wrong with a link. Never who said so, because nobody should have to
 * hesitate, and because the organiser may know everyone who has the link.
 */
export const file = internalMutation({
  args: {
    sessionDigest: v.string(),
    publicId: v.string(),
    reason: reportReason,
    /** The idea it is about, if the guest named one. */
    wishId: v.union(v.string(), v.null()),
  },
  handler: async (ctx, { sessionDigest, publicId, reason, ...args }): Promise<boolean> => {
    const now = Date.now();
    const session = await findSession(ctx, sessionDigest, now);
    const open = session && (await openShare(ctx, session, publicId, now));
    if (!open) return false;
    const { _id: shareId } = open.share;
    const wishId = args.wishId && ctx.db.normalizeId("wishes", args.wishId);
    const hosts = wishId ? await shopsOf(ctx, open.share, wishId) : [];
    // It is not on this link, or not any more.
    if (!hosts || (args.wishId && !wishId)) return false;

    const reports = await ctx.db
      .query("reports")
      .withIndex("by_share_and_resolution", (q) => q.eq("shareId", shareId).eq("resolution", null))
      .take(MAX_OPEN);
    const same = reports.find((other) => other.reason === reason && other.wishId === wishId);
    if (same) {
      await ctx.db.patch("reports", same._id, { hosts, times: same.times + 1, lastAt: now });
    } else if (reports.length < MAX_OPEN) {
      const open = { resolution: null, resolvedAt: null };
      const report = { shareId, reason, wishId: wishId || null, hosts };
      await ctx.db.insert("reports", { ...report, times: 1, lastAt: now, ...open });
    }
    return true;
  },
});

/** The shops that a link shows for an idea. Null if it does not show the idea. */
async function shopsOf(
  ctx: QueryCtx,
  share: Doc<"shares">,
  wishId: Id<"wishes">,
): Promise<string[] | null> {
  const selection = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id).eq("wishId", wishId))
    .unique();
  const wish = await ctx.db.get("wishes", wishId);
  if (!selection || !wish) return null;
  const saved = await Promise.all(selection.optionIds.map((id) => ctx.db.get("options", id)));
  const options = saved.flatMap((option) => onLink(share, wish.kind, option, selection) ?? []);
  if (options.length === 0) return null;
  return [...new Set(options.flatMap(({ offers }) => offers.map(({ url }) => shopHost(url))))];
}
