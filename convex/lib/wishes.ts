import { type Addition, isSamePrice, type LinkAnswer } from "../../shared/edits.ts";
import { LIMITS, type WishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  changeMarker,
  isUsual,
  joinLinks,
  newOpaqueValue,
  nothing,
  refreshSelection,
  type Selected,
  selectWish,
  sharesOf,
} from "./shares.ts";
import { addSlot } from "./slots.ts";

/** Whether one link shows an idea. */
type ShownIn = Pick<LinkAnswer, "shareId" | "shown">;

/** An idea on its way to a list. Copies already have a picture. */
export type NewWish = WishInput & Pick<Doc<"wishes">, "picture">;

/** The only way to create a wish, so that none can exist without its slot. */
export async function insertWish(
  ctx: MutationCtx,
  listId: Id<"lists">,
  { options, ...wish }: NewWish,
  /** What the organiser said about some of the links. The others do what they do by themselves. */
  links: ShownIn[] = [],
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
  const { kind } = wish;
  const shares = (await sharesOf(ctx, listId)).filter(
    (share) =>
      links.find(({ shareId }) => shareId === share._id)?.shown ??
      (share.follows && isUsual(share, kind)),
  );
  if (shares.length > 0) {
    await joinLinks(ctx, shares, { wishId, kind }, await optionsOf(ctx, wishId));
  }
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

/** Guests may have acted on a wish that was on a link, whether or not they did. */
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
 * Answers what was not there before.
 */
export async function saveOptions(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  options: WishInput["options"],
): Promise<Selected> {
  const old = await optionsOf(ctx, wishId);
  const added: Selected = { optionIds: [], offerIds: [] };
  for (const [order, { id, label, price, ...option }] of options.entries()) {
    const saved = old.find(({ _id }) => _id === id);
    const offers = option.offers.map((offer) => {
      const known = saved?.offers.find(({ id }) => id === offer.id);
      const isAsSeen =
        known?.url === offer.url && isSamePrice(known.price ?? saved!.price, offer.price ?? price);
      const { seenAt = isAsSeen ? known.seenAt : undefined, ...rest } = offer;
      const id = known?.id ?? newOpaqueValue();
      if (!known) added.offerIds.push(id);
      return { ...rest, id, ...(seenAt !== undefined && { seenAt }) };
    });
    const fields = { label, price, offers, order };
    if (saved) await ctx.db.patch("options", saved._id, fields);
    else added.optionIds.push(await ctx.db.insert("options", { wishId, ...fields }));
  }
  for (const { _id } of old) {
    if (!options.some(({ id }) => id === _id)) await ctx.db.delete("options", _id);
  }
  return added;
}

/**
 * Brings every link with this wish up to date after an edit. What is no longer within a link's cap
 * leaves it until it is again. Something new joins a link only if the organiser said so or the link
 * follows the list, and an idea leaves the links that they took it off. It joins those that they
 * put it on.
 */
export async function refreshLinks(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  answers: LinkAnswer[] = [],
  /** What was not there before the edit. */
  added: Selected = nothing,
): Promise<void> {
  const wish = (await ctx.db.get("wishes", wishId))!;
  const options = await optionsOf(ctx, wishId);
  const selections = await selectionsOf(ctx, wishId);
  for (const selection of selections) {
    const { shareId } = selection;
    const answer = answers.find((one) => one.shareId === shareId);
    if (answer?.shown === false) {
      await selectWish(ctx, shareId, { wishId, optionIds: [], offerIds: [] });
    } else {
      const share = await ctx.db.get("shares", shareId);
      const chosen = share?.follows ? added : addedBy(options, answer?.added ?? []);
      await refreshSelection(ctx, selection, wish, options, chosen);
    }
  }
  const isNew = ({ shareId, shown }: LinkAnswer) =>
    shown && !selections.some((selection) => selection.shareId === shareId);
  if (!answers.some(isNew)) return;
  const shares = await sharesOf(ctx, wish.listId);
  const joined = shares.filter(({ _id }) =>
    answers.some((answer) => isNew(answer) && answer.shareId === _id),
  );
  await joinLinks(ctx, joined, { wishId, kind: wish.kind }, options);
}

/** Shows something new about an idea on those of its links that follow the list. */
export async function showInFollowing(
  ctx: MutationCtx,
  wishId: Id<"wishes">,
  added: Selected,
): Promise<void> {
  const wish = (await ctx.db.get("wishes", wishId))!;
  const options = await optionsOf(ctx, wishId);
  for (const selection of await selectionsOf(ctx, wishId)) {
    const share = await ctx.db.get("shares", selection.shareId);
    if (share?.follows) await refreshSelection(ctx, selection, wish, options, added);
  }
}

/** Options and shops are saved in the order of the form, so their places in it still name them. */
function addedBy(options: Doc<"options">[], additions: Addition[]): Selected {
  const optionIds: Selected["optionIds"] = [];
  const offerIds: string[] = [];
  for (const { option: index, offer } of additions) {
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
