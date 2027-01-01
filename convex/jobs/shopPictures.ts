import { v } from "convex/values";
import { PICTURES_PER_DAY } from "../../shared/pictures.ts";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { type ActionCtx, env, internalMutation } from "../_generated/server";
import { placeOf } from "../lib/shopPages.ts";
import { expectPicture } from "../owner/pictures.ts";

/**
 * Pictures from the pages of shops. Only the Worker can make copies of a picture and store them, so
 * we ask it to. All it gets from here is which one. It asks back for the rest with its own key, so
 * nobody else can make it fetch anything.
 */

/** Pages with a picture that we can't use often have another one. */
const ATTEMPTS = 3;
/** With everything that comes before, this has to fit into `LEASE` in lookups. */
const TIMEOUT_MS = 16_000;
/** So that there is always room for the organiser's own photos. */
const PER_DAY = PICTURES_PER_DAY - 20;

/**
 * Has the Worker fetch the first of these pictures that works. Null if that can't even be tried. It
 * is there once `findReady` finds it, and nothing else may depend on it.
 */
export async function fetchPicture(
  ctx: ActionCtx,
  accountId: Id<"accounts">,
  addresses: string[],
): Promise<Id<"pictures"> | null> {
  if (!env.APP_URL || addresses.length === 0) return null;
  const from = addresses.slice(0, ATTEMPTS);
  const expect = internal.jobs.shopPictures.expect;
  const pictureId: Id<"pictures"> | null = await ctx.runMutation(expect, { accountId, from });
  if (!pictureId) return null;
  try {
    const response = await fetch(`${env.APP_URL}/service/pictures`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pictureId }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) report(`http_${response.status}`);
    await response.body?.cancel();
  } catch {
    report("no_answer");
  }
  return pictureId;
}

const report = (problem: string) =>
  console.error(JSON.stringify({ event: "picture_not_fetched", problem }));

export const expect = internalMutation({
  args: { accountId: v.id("accounts"), from: v.array(v.string()) },
  handler: async (ctx, { accountId, from }): Promise<Id<"pictures"> | null> => {
    if (!(await ctx.db.get("accounts", accountId))) return null;
    const expected = await expectPicture(ctx, accountId, PER_DAY, from);
    return typeof expected === "string" ? null : expected.pictureId;
  },
});

/** For the Worker: where to get a picture, and what to call its files. Answers only once. */
export const take = internalMutation({
  args: { pictureId: v.string() },
  handler: async (ctx, { pictureId }): Promise<{ key: string; from: string[] } | null> => {
    const id = ctx.db.normalizeId("pictures", pictureId);
    const picture = id && (await ctx.db.get("pictures", id));
    if (picture?.state !== "uploading" || !picture.from) return null;
    await ctx.db.patch("pictures", picture._id, { from: undefined });
    return { key: picture.key, from: picture.from.map(placeOf) };
  },
});
