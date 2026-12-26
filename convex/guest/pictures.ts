import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalQuery, type QueryCtx } from "../_generated/server";
import { findSession, type OpenShare, openShare } from "./access.ts";
import { findShown } from "./shown.ts";

/** Where the files of a picture are, if this link shows it on an idea or as the cover right now. */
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
    if (!open || !pictureId || !(await shows(ctx, open, pictureId))) return null;
    const picture = await ctx.db.get("pictures", pictureId);
    return picture && { key: picture.key };
  },
});

async function shows(
  ctx: QueryCtx,
  { share, list }: OpenShare,
  pictureId: Id<"pictures">,
): Promise<boolean> {
  if (list.cover?.id === pictureId) return true;
  const wishes = await ctx.db
    .query("wishes")
    .withIndex("by_picture_and_list", (q) => q.eq("picture.id", pictureId).eq("listId", list._id))
    .collect();
  const shown = await Promise.all(wishes.map(({ _id }) => findShown(ctx, share, _id)));
  return shown.some(Boolean);
}
