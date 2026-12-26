import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { findSession, openShare } from "./access.ts";
import { findShown } from "./shown.ts";

/** Where the files of a picture are, if this link shows an idea with it right now. */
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
    const wishes = await ctx.db
      .query("wishes")
      .withIndex("by_picture_and_list", (q) =>
        q.eq("picture.id", pictureId).eq("listId", open.share.listId),
      )
      .collect();
    const shown = await Promise.all(wishes.map(({ _id }) => findShown(ctx, open.share, _id)));
    if (!shown.some(Boolean)) return null;
    const picture = await ctx.db.get("pictures", pictureId);
    return picture && { key: picture.key };
  },
});
