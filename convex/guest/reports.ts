import { v } from "convex/values";
import { shopHost } from "../../shared/shopLink.ts";
import { internalMutation } from "../_generated/server";
import { reportReason } from "../lib/validators.ts";
import { findSession, openShare } from "./access.ts";
import { findShown, type ShownWish } from "./shown.ts";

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
    const shown = wishId ? await findShown(ctx, open.share, wishId) : null;
    // It is not on this link, or not any more.
    if (args.wishId && !shown) return false;
    const hosts = shown ? shopsOf(shown) : [];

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

/** The shops that a link shows for an idea. */
const shopsOf = ({ options }: ShownWish): string[] => [
  ...new Set(options.flatMap(({ offers }) => offers.map(({ url }) => shopHost(url)))),
];
