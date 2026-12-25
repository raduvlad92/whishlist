import { v } from "convex/values";
import { constantTimeEqual } from "../../shared/crypto.ts";
import type { Id } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { findSession, findUsableShare, SHARE_GRANT_LIFETIME, wouldSpoil } from "./access.ts";

/**
 * A browser that may not have a valid session yet. The Worker supplies the digest of a fresh one
 * for that case, so a client can never choose its own.
 */
export const visitor = {
  sessionDigest: v.union(v.string(), v.null()),
  freshSessionDigest: v.string(),
};

/** What the Worker needs to know to keep the browser's cookie in step. */
export type Entry = { usesFreshSession: boolean; sessionExpiresAt: number };

/** Makes sure that this browser has a session which lasts at least until then. */
export async function enter(
  ctx: MutationCtx,
  args: { sessionDigest: string | null; freshSessionDigest: string },
  until: number,
  now: number,
): Promise<{ sessionId: Id<"guestSessions">; entry: Entry }> {
  const existing = args.sessionDigest ? await findSession(ctx, args.sessionDigest, now) : null;
  const expiresAt = Math.max(existing?.expiresAt ?? 0, until);
  const entry = { usesFreshSession: !existing, sessionExpiresAt: expiresAt };
  if (existing) {
    await ctx.db.patch("guestSessions", existing._id, { expiresAt });
    return { sessionId: existing._id, entry };
  }
  const digest = args.freshSessionDigest;
  return { sessionId: await ctx.db.insert("guestSessions", { digest, expiresAt }), entry };
}

/** Trades a link's secret for a grant on this browser's session. */
export const exchange = internalMutation({
  args: {
    publicId: v.string(),
    secretDigest: v.string(),
    ...visitor,
    ownerDigest: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args): Promise<Entry | "own_list" | null> => {
    const now = Date.now();
    const open = await findUsableShare(ctx, args.publicId, now);
    if (!open || !constantTimeEqual(open.share.secretDigest, args.secretDigest)) return null;
    if (await wouldSpoil(ctx, open, args.ownerDigest, now)) return "own_list";

    const expiresAt = now + SHARE_GRANT_LIFETIME;
    const { sessionId, entry } = await enter(ctx, args, expiresAt, now);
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

    return entry;
  },
});
