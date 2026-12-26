import { type Addition, isSamePrice, type LinkAnswer } from "../../shared/edits.ts";
import { LIMITS, type WishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  changeMarker,
  newOpaqueValue,
  refreshSelection,
  type Selected,
  selectWish,
} from "./shares.ts";
import { addSlot } from "./slots.ts";

/** An idea on its way to a list. Copies already have a picture. */
export type NewWish = WishInput & Pick<Doc<"wishes">, "picture">;

/** The only way to create a wish, so that none can exist without its slot. */
export async function insertWish(
  ctx: MutationCtx,
  listId: Id<"lists">,
  { options, ...wish }: NewWish,
): Promise<Id<"wishes">> {
  const last = await ctx.db
    .query("wishes")
    .withIndex("by_list_and_order", (q) => q.eq("listId", listId))
    .order("desc")
    .first();
  const order = last ? last.order + 1 : 0;
  const fields = { ...wish, state: "listed" as const, order, revision: 1 };
  const wishId = await ctx.db.insert("wishes", { listId, ...fields });
  await addSlot(ctx, wishId);
  await saveOptions(ctx, wishId, options);
  return wishId;
}

/** The ideas on a list, in order. */
export function listedWishes(ctx: QueryCtx, listId: Id<"lists">): Promise<Doc<"wishes">[]> {
  return ctx.db
    .query("wishes")
    .withIndex("by_list_and_state_and_order", (q) => q.eq("listId", listId).eq("state", "listed"))
    .take(LIMITS.wishesPerList);
}

export function optionsOf(ctx: QueryCtx, wishId: Id<"wishes">): Promise<Doc<"options">[]> {
  return ctx.db
    .query("options")
    .withIndex("by_wish_and_order", (q) => q.eq("wishId", wishId))
    .collect();
}

/** Guests may have acted on a wish that was on a link, so its type can no longer change. */
export async function wasShared(ctx: QueryCtx, wish: Doc<"wishes">): Promise<boolean> {
  if (wish.wasShared) return true;
  const selection = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wish._id))
    .first();
  return selection !== null;
}

/**
 * Makes a wish's options and their shop links exactly these, in this order. A date on which a shop
 * showed a price stays until the price or the link is another one. Then it is the organiser's.
 */
export async function saveOptions(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  options: WishInput["options"],
): Promise<void> {
  const old = await optionsOf(ctx, wishId);
  for (const [order, { id, label, price, ...option }] of options.entries()) {
    const saved = old.find(({ _id }) => _id === id);
    const offers = option.offers.map((offer) => {
      const known = saved?.offers.find(({ id }) => id === offer.id);
      const isAsSeen =
        known?.url === offer.url && isSamePrice(known.price ?? saved!.price, offer.price ?? price);
      const { seenAt = isAsSeen ? known.seenAt : undefined, ...rest } = offer;
      const id = known?.id ?? newOpaqueValue();
      return { ...rest, id, ...(seenAt !== undefined && { seenAt }) };
    });
    const fields = { label, price, offers, order };
    if (saved) await ctx.db.patch("options", saved._id, fields);
    else await ctx.db.insert("options", { wishId, ...fields });
  }
  for (const { _id } of old) {
    if (!options.some(({ id }) => id === _id)) await ctx.db.delete("options", _id);
  }
}

/**
 * Brings every link with this wish up to date after an edit. What is no longer within a link's cap
 * leaves it until it is again. Something new joins a link only if the organiser said so, and an
 * idea leaves the links that they don't want to show the change.
 */
export async function refreshLinks(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  answers: LinkAnswer[] = [],
): Promise<void> {
  const wish = (await ctx.db.get("wishes", wishId))!;
  const options = await optionsOf(ctx, wishId);
  for (const selection of await selectionsOf(ctx, wishId)) {
    const { shareId } = selection;
    const answer = answers.find((one) => one.shareId === shareId);
    if (answer?.shown === false) {
      await selectWish(ctx, shareId, { wishId, optionIds: [], offerIds: [] });
    } else {
      await refreshSelection(ctx, selection, wish, options, addedBy(options, answer?.added ?? []));
    }
  }
}

/** Options and shops are saved in the order of the form, so their places in it still name them. */
function addedBy(options: Doc<"options">[], added: Addition[]): Selected {
  const optionIds: Selected["optionIds"] = [];
  const offerIds: string[] = [];
  for (const { option: index, offer } of added) {
    const { _id, offers } = options[index]!;
    if (offer === null) optionIds.push(_id);
    offerIds.push(...(offer === null ? offers : [offers[offer]!]).map(({ id }) => id));
  }
  return { optionIds, offerIds };
}

/** Tells everyone who sees this wish that it has a new place. What they can choose is the same. */
export async function announceMove(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  for (const { optionIds, shareId } of await selectionsOf(ctx, wishId)) {
    if (optionIds.length > 0) await changeMarker(ctx, shareId);
  }
}

export async function removeFromLinks(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  for (const { _id, shareId, optionIds } of await selectionsOf(ctx, wishId)) {
    await ctx.db.delete("shareSelections", _id);
    if (optionIds.length > 0) await changeMarker(ctx, shareId);
  }
}

/** What every link shows of a wish, including links that no longer work. */
export function selectionsOf(ctx: QueryCtx, wishId: Id<"wishes">) {
  return ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
}
