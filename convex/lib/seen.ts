import { isSamePrice } from "../../shared/edits.ts";
import { productPage } from "../../shared/shops.ts";
import type { WishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** What a shop's page showed when this organiser last had it looked at. */
export async function lastLookup(
  ctx: QueryCtx,
  accountId: Id<"accounts">,
  link: string,
): Promise<Doc<"lookups"> | null> {
  const page = productPage(link);
  if (!page) return null;
  return ctx.db
    .query("lookups")
    .withIndex("by_account_and_address", (q) =>
      q.eq("accountId", accountId).eq("address", page.address),
    )
    .order("desc")
    .filter((q) => q.neq(q.field("found"), undefined))
    .first();
}

/**
 * Adds when a shop's page showed a price, wherever the organiser left it as it was there. The form
 * can't say so itself, because then anyone could claim it about any price.
 */
export async function withSeen<Idea extends WishInput>(
  ctx: QueryCtx,
  accountId: Id<"accounts">,
  idea: Idea,
): Promise<Idea> {
  const check = async (offer: Offer, usual: Offer["price"]): Promise<Offer> => {
    const price = offer.price ?? usual;
    const found = price && (await lastLookup(ctx, accountId, offer.url))?.found;
    return found && isSamePrice(found.price, price) ? { ...offer, seenAt: found.at } : offer;
  };
  const options = await Promise.all(
    idea.options.map(async (option) => ({
      ...option,
      offers: await Promise.all(option.offers.map((offer) => check(offer, option.price))),
    })),
  );
  return { ...idea, options };
}

type Offer = WishInput["options"][number]["offers"][number];
