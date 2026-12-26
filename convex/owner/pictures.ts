import { v } from "convex/values";
import type { PictureCode } from "../../shared/contracts.ts";
import { type Picture, PICTURES_PER_DAY } from "../../shared/pictures.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "../_generated/server";
import { discard } from "../lib/pictures.ts";
import { isPaused } from "../lib/pauses.ts";
import { newOpaqueValue } from "../lib/shares.ts";
import { signedInAccount } from "./account.ts";
import { refuse } from "./input.ts";

/**
 * Organisers upload pictures through our Worker, which passes their sign-in on. That is why these
 * are internal, although they go by who is signed in.
 */

const DAY = 24 * 60 * 60 * 1000;

type Refused = Extract<PictureCode, "signed_out" | "too_many_pictures" | "pictures_paused">;

/** Comes before there is any file, so that no file can exist that we don't know about. */
export const begin = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ pictureId: Id<"pictures">; key: string } | Refused> => {
    const account = await signedInAccount(ctx);
    if (!account) return "signed_out";
    if (isPaused("pictures")) return "pictures_paused";
    const recent = await ctx.db
      .query("pictures")
      .withIndex("by_account", (q) =>
        q.eq("accountId", account._id).gt("_creationTime", Date.now() - DAY),
      )
      .take(PICTURES_PER_DAY);
    if (recent.length === PICTURES_PER_DAY) return "too_many_pictures";
    const key = newOpaqueValue();
    const pictureId = await ctx.db.insert("pictures", {
      accountId: account._id,
      key,
      state: "uploading",
      wishId: null,
      size: null,
      changedAt: Date.now(),
    });
    return { pictureId, key };
  },
});

/**
 * The files are there. Goes by the picture alone, which only the Worker can name: a sign-in lasts
 * for a minute, and an upload can take longer.
 */
export const finish = internalMutation({
  args: { pictureId: v.string(), width: v.number(), height: v.number(), bytes: v.number() },
  handler: async (ctx, { pictureId, ...size }): Promise<Picture | null> => {
    const id = ctx.db.normalizeId("pictures", pictureId);
    const picture = id && (await ctx.db.get("pictures", id));
    if (picture?.state !== "uploading") return null;
    // Nothing may join an account that has just been deleted.
    if (!(await ctx.db.get("accounts", picture.accountId))) return null;
    await ctx.db.patch("pictures", picture._id, { state: "ready", size, changedAt: Date.now() });
    return { id: picture._id, width: size.width, height: size.height };
  },
});

/** Where the files of one of their own pictures are. */
export const find = internalQuery({
  args: { pictureId: v.string() },
  handler: async (ctx, { pictureId }): Promise<{ key: string } | null> => {
    const id = ctx.db.normalizeId("pictures", pictureId);
    const picture = id && (await ctx.db.get("pictures", id));
    const account = await signedInAccount(ctx);
    if (!account || picture?.accountId !== account._id || picture.state !== "ready") return null;
    return { key: picture.key };
  },
});

/**
 * Gives an idea this picture, or none if it is null. A picture belongs to one idea at most, so the
 * one that it replaces has no use any more.
 */
export async function setPicture(
  ctx: MutationCtx,
  { _id: wishId, picture: old }: Pick<Doc<"wishes">, "_id" | "picture">,
  accountId: Id<"accounts">,
  pictureId: string | null,
): Promise<void> {
  if (pictureId === (old?.id ?? null)) return;
  if (old) await discard(ctx, old.id);
  if (pictureId === null) return ctx.db.patch("wishes", wishId, { picture: null });
  const id = ctx.db.normalizeId("pictures", pictureId);
  const picture = id && (await ctx.db.get("pictures", id));
  // Whoever takes too long to save finds it gone, see convex/jobs/pictures.ts.
  const isFree = picture?.state === "ready" && picture.wishId === null;
  if (!isFree || picture.accountId !== accountId) throw refuse("picture_gone");
  await ctx.db.patch("pictures", picture._id, { wishId, changedAt: Date.now() });
  const { width, height } = picture.size!;
  await ctx.db.patch("wishes", wishId, { picture: { id: picture._id, width, height } });
}
