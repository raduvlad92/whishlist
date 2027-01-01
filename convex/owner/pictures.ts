import { v } from "convex/values";
import type { PictureCode } from "../../shared/contracts.ts";
import { type Picture, PICTURES_PER_DAY } from "../../shared/pictures.ts";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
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

type Begun = { pictureId: Id<"pictures">; key: string };
type Refused = Extract<PictureCode, "signed_out" | "too_many_pictures" | "pictures_paused">;

export const begin = internalMutation({
  args: {},
  handler: async (ctx): Promise<Begun | Refused> => {
    const account = await signedInAccount(ctx);
    return account ? expectPicture(ctx, account._id, PICTURES_PER_DAY) : "signed_out";
  },
});

/** Comes before there is any file, so that no file can exist that we don't know about. */
export async function expectPicture(
  ctx: MutationCtx,
  accountId: Id<"accounts">,
  mostPerDay: number,
  /** Where the Worker can get it. Missing if somebody is uploading it. */
  from?: string[],
): Promise<Begun | Exclude<Refused, "signed_out">> {
  if (isPaused("pictures")) return "pictures_paused";
  const recent = await ctx.db
    .query("pictures")
    .withIndex("by_account", (q) =>
      q.eq("accountId", accountId).gt("_creationTime", Date.now() - DAY),
    )
    .take(mostPerDay);
  if (recent.length === mostPerDay) return "too_many_pictures";
  const key = newOpaqueValue();
  const pictureId = await ctx.db.insert("pictures", {
    accountId,
    key,
    state: "uploading",
    size: null,
    changedAt: Date.now(),
    ...(from && { from }),
  });
  return { pictureId, key };
}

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

/** A picture that is there, as a page needs it. */
export async function findReady(
  ctx: QueryCtx,
  accountId: Id<"accounts">,
  pictureId: Id<"pictures"> | null,
): Promise<Shown | null> {
  const picture = pictureId && (await ctx.db.get("pictures", pictureId));
  if (picture?.accountId !== accountId || !isThere(picture)) return null;
  const { width, height } = picture.size!;
  return { id: picture._id, width, height };
}

/** Where the files of one of their own pictures are. */
export const find = internalQuery({
  args: { pictureId: v.string() },
  handler: async (ctx, { pictureId }): Promise<{ key: string } | null> => {
    const id = ctx.db.normalizeId("pictures", pictureId);
    const picture = id && (await ctx.db.get("pictures", id));
    const account = await signedInAccount(ctx);
    if (!account || picture?.accountId !== account._id || !isThere(picture)) return null;
    return { key: picture.key };
  },
});

const isThere = ({ state }: Doc<"pictures">) => state === "ready" || state === "used";

/** What an idea or a list says about its picture. Everything that a page needs to show it. */
type Shown = NonNullable<Doc<"wishes">["picture"]>;

/**
 * Gives something this picture, or none if it is null. `save` has to write it down. The one that it
 * replaces goes, unless a copy of the idea still shows it.
 */
export async function changePicture(
  ctx: MutationCtx,
  accountId: Id<"accounts">,
  old: Shown | null | undefined,
  pictureId: string | null,
  save: (picture: Shown | null) => Promise<void>,
): Promise<void> {
  if (pictureId === (old?.id ?? null)) return;
  await save(pictureId === null ? null : await take(ctx, accountId, pictureId));
  if (old) await release(ctx, old.id);
}

async function take(
  ctx: MutationCtx,
  accountId: Id<"accounts">,
  pictureId: string,
): Promise<Shown> {
  const picture = await findReady(ctx, accountId, ctx.db.normalizeId("pictures", pictureId));
  // Whoever takes too long to save finds it gone, see convex/jobs/pictures.ts.
  if (!picture) throw refuse("picture_gone");
  await markUsed(ctx, picture.id);
  return picture;
}

export const markUsed = (ctx: MutationCtx, pictureId: Id<"pictures">) =>
  ctx.db.patch("pictures", pictureId, { state: "used" });

/** Call this after something stopped showing it. */
export async function release(ctx: MutationCtx, pictureId: Id<"pictures">): Promise<void> {
  if (!(await isShown(ctx, pictureId))) await discard(ctx, pictureId);
}

/** Whether anything of the organiser's shows it. */
export async function isShown(ctx: QueryCtx, pictureId: Id<"pictures">): Promise<boolean> {
  const wish = await ctx.db
    .query("wishes")
    .withIndex("by_picture_and_list", (q) => q.eq("picture.id", pictureId))
    .first();
  const idea = await ctx.db
    .query("privateIdeas")
    .withIndex("by_picture", (q) => q.eq("picture.id", pictureId))
    .first();
  const list = await ctx.db
    .query("lists")
    .withIndex("by_cover", (q) => q.eq("cover.id", pictureId))
    .first();
  const row = await ctx.db
    .query("batchRows")
    .withIndex("by_picture", (q) => q.eq("picture.id", pictureId))
    .first();
  return [wish, idea, list, row].some((one) => one !== null);
}
