import { v } from "convex/values";
import type { Picture } from "../../shared/pictures.ts";
import type { Product } from "../../shared/productPage.ts";
import { productPage } from "../../shared/shops.ts";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { action, internalMutation, internalQuery } from "../_generated/server";
import { type Attempt, carryOut, dueAfter, refusedUs, roomToday, START } from "../jobs/lookups.ts";
import { fetchPicture } from "../jobs/shopPictures.ts";
import { isShopOn } from "../lib/shopPages.ts";
import { lastLookup } from "../lib/seen.ts";
import { requireAccount } from "./account.ts";
import { findReady } from "./pictures.ts";

/**
 * Looks at the shop's page for a link in the form of one idea. Nothing is saved with the idea: the
 * form fills in what is missing, and the organiser saves it or not.
 */

/** Why there is nothing to fill in. "unknown" means that we don't open links like this one. */
type Problem = "unknown" | "unreadable" | "limit";
export type Look =
  | { problem: Problem }
  | { problem: null; product: Omit<Product, "pictures">; picture: Picture | null; more: number };

export const look = action({
  args: { link: v.string() },
  handler: async (ctx, { link }): Promise<Look> => {
    const begin = internal.owner.shopPages.begin;
    const begun: Attempt | Problem = await ctx.runMutation(begin, { link });
    if (typeof begun === "string") return { problem: begun };
    const { product: found, picture } = await carryOut(ctx, begun);
    if (!found) return { problem: "unreadable" };
    const { pictures, ...product } = found;
    return { problem: null, product, picture, more: pictures.length };
  },
});

export const begin = internalMutation({
  args: { link: v.string() },
  handler: async (ctx, { link }): Promise<Attempt | Problem> => {
    const { _id: accountId } = await requireAccount(ctx);
    const page = productPage(link);
    if (!page || !isShopOn(page.shop)) return "unknown";
    const now = Date.now();
    if (await refusedUs(ctx, page.shop, now)) return "unreadable";
    if ((await roomToday(ctx, accountId)) === 0) return "limit";
    const fields = { accountId, ...page, ...START, dueAt: dueAfter(now) };
    return { id: await ctx.db.insert("lookups", fields), attempt: START.attempts, accountId, page };
  },
});

/** Another picture from a page that `look` has just read, by its place there. Null if it fails. */
export const picture = action({
  args: { link: v.string(), place: v.number() },
  handler: async (ctx, args): Promise<Picture | null> => {
    const pages = internal.owner.shopPages;
    type Known = { accountId: Id<"accounts">; address: string } | null;
    const known: Known = await ctx.runQuery(pages.findPicture, args);
    const pictureId = known && (await fetchPicture(ctx, known.accountId, [known.address]));
    return pictureId && ctx.runQuery(pages.ownPicture, { pictureId });
  },
});

export const findPicture = internalQuery({
  args: { link: v.string(), place: v.number() },
  handler: async (ctx, { link, place }) => {
    const { _id: accountId } = await requireAccount(ctx);
    const address = (await lastLookup(ctx, accountId, link))?.found?.pictures[place];
    return address === undefined ? null : { accountId, address };
  },
});

export const ownPicture = internalQuery({
  args: { pictureId: v.id("pictures") },
  handler: async (ctx, { pictureId }): Promise<Picture | null> =>
    findReady(ctx, (await requireAccount(ctx))._id, pictureId),
});
