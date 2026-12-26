import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { happened } from "../lib/happened.ts";
import { findOwnerSession, findReveal, findUsableShare, isRevealed } from "./access.ts";

/**
 * Records that an organiser wants to see what is covered on their own list. It lasts for a while,
 * or until they sign out, and grants nothing: they still need the link itself.
 */
export const confirm = internalMutation({
  args: { publicId: v.string(), ownerDigest: v.string() },
  handler: async (ctx, { publicId, ownerDigest }): Promise<boolean> => {
    const now = Date.now();
    const open = await findUsableShare(ctx, publicId, now);
    const session = await findOwnerSession(ctx, ownerDigest, now);
    if (!open || session?.accountId !== open.list.accountId) return false;
    const reveal = { ownerSessionId: session._id, listId: open.list._id };
    const earlier = await findReveal(ctx, reveal);
    if (isRevealed(earlier, now)) return true;
    if (earlier) await ctx.db.delete("reveals", earlier._id);
    await ctx.db.insert("reveals", reveal);
    await happened(ctx, "reveals", open.list._id);
    return true;
  },
});
