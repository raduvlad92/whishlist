import { v } from "convex/values";
import type { Picture } from "../../shared/pictures.ts";
import {
  type OpenProduct,
  type OpenText,
  type Product,
  readOpenProduct,
} from "../../shared/productPage.ts";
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
 *
 * Some shops only show their pages to people. An organiser can send what such a page says from their
 * own browser, see web/owner/openPage.ts. We can't check that, so it never counts as seen by us.
 */

/** Why there is nothing to fill in. "unknown" means that we don't open links like this one. */
type Problem = "unknown" | "unreadable" | "limit";
export type Look =
  | { problem: Problem }
  | {
      problem: null;
      product: Omit<Product, "pictures">;
      picture: Picture | null;
      more: number;
      isOutdated: boolean;
    };

/** As much as fits into an address, which is how our button in the browser sends it. */
const MOST_TEXT = 1_000_000;

export const look = action({
  args: {
    link: v.string(),
    /** What the page says, if the organiser had it open. Otherwise we ask the shop for it. */
    open: v.optional(v.object({ text: v.string(), loaded: v.string() })),
  },
  handler: async (ctx, { link, open: brought }): Promise<Look> => {
    // Reading takes time, so it is not for everyone.
    const isKnown = (await ctx.auth.getUserIdentity()) !== null;
    const open = isKnown && brought ? readOpen(link, brought) : null;
    const begin = internal.owner.shopPages.begin;
    const asked = { link, wasOpen: open !== null };
    const begun: Attempt | Problem = await ctx.runMutation(begin, asked);
    if (typeof begun === "string") return { problem: begun };
    const { product: found, picture } = await carryOut(ctx, begun, open?.product);
    if (!found) return { problem: "unreadable" };
    const { pictures, ...product } = found;
    const isOutdated = open?.isOutdated ?? false;
    return { problem: null, product, picture, more: pictures.length, isOutdated };
  },
});

function readOpen(link: string, open: OpenText): OpenProduct | null {
  const page = productPage(link);
  if (!page || open.text.length > MOST_TEXT) return null;
  return readOpenProduct(open, page, new Date().toISOString().slice(0, 10));
}

export const begin = internalMutation({
  args: { link: v.string(), wasOpen: v.boolean() },
  handler: async (ctx, { link, wasOpen }): Promise<Attempt | Problem> => {
    const { _id: accountId } = await requireAccount(ctx);
    const page = productPage(link);
    if (!page || !isShopOn(page.shop)) return "unknown";
    const now = Date.now();
    if (!wasOpen && (await refusedUs(ctx, page.shop, now))) return "unreadable";
    if ((await roomToday(ctx, accountId)) === 0) return "limit";
    const open = wasOpen ? { wasOpen } : {};
    const fields = { accountId, ...page, ...open, ...START, dueAt: dueAfter(now) };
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
