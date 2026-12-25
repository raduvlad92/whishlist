import { v } from "convex/values";
import { constantTimeEqual } from "../../shared/crypto.ts";
import { internalMutation } from "../_generated/server";
import { findSession, findUsableShare, SHARE_GRANT_LIFETIME, wouldSpoil } from "./access.ts";

/**
 * Trades a link's secret for a grant on this browser's session. The Worker supplies a fresh
 * session digest in case the browser has no valid session, so a client can never choose its own.
 */
export const exchange = internalMutation({
  args: {
    publicId: v.string(),
    secretDigest: v.string(),
    sessionDigest: v.union(v.string(), v.null()),
    freshSessionDigest: v.string(),
    ownerDigest: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const open = await findUsableShare(ctx, args.publicId, now);
    if (!open || !constantTimeEqual(open.share.secretDigest, args.secretDigest)) return null;
    if (await wouldSpoil(ctx, open, args.ownerDigest, now)) return "own_list";

    const expiresAt = now + SHARE_GRANT_LIFETIME;
    const existing = args.sessionDigest ? await findSession(ctx, args.sessionDigest, now) : null;
    const sessionExpiresAt = Math.max(existing?.expiresAt ?? 0, expiresAt);
    const sessionId = existing
      ? existing._id
      : await ctx.db.insert("guestSessions", {
          digest: args.freshSessionDigest,
          expiresAt: sessionExpiresAt,
        });
    if (existing) await ctx.db.patch("guestSessions", sessionId, { expiresAt: sessionExpiresAt });

    const grant = await ctx.db
      .query("shareGrants")
      .withIndex("by_session_and_share", (q) =>
        q.eq("sessionId", sessionId).eq("shareId", open.share._id),
      )
      .unique();
    const access = { shareVersion: open.share.version, expiresAt };
    if (grant) await ctx.db.patch("shareGrants", grant._id, access);
    else {
      await ctx.db.insert("shareGrants", { sessionId, shareId: open.share._id, ...access });
    }

    return { usesFreshSession: !existing, sessionExpiresAt };
  },
});
