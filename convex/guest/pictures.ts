import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { findSession, openShare } from "./access.ts";
import { findShown } from "./shown.ts";

/** Where the files of a picture are, if this link shows the idea that it belongs to right now. */
export const find = internalQuery({
  args: {
    publicId: v.string(),
    sessionDigest: v.string(),
    pictureId: v.string(),
    now: v.number(),
  },
  handler: async (ctx, args): Promise<{ key: string } | null> => {
    const { publicId, sessionDigest, now } = args;
    const session = await findSession(ctx, sessionDigest, now);
    const open = session && (await openShare(ctx, session, publicId, now));
    const pictureId = ctx.db.normalizeId("pictures", args.pictureId);
    if (!open || !pictureId) return null;
    const picture = await ctx.db.get("pictures", pictureId);
    const shown = picture?.wishId && (await findShown(ctx, open.share, picture.wishId));
    return shown ? { key: picture.key } : null;
  },
});
