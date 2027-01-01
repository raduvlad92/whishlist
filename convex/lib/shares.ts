import type { WithoutSystemFields } from "convex/server";
import { withinCap } from "../../shared/caps.ts";
import type { Kind } from "../../shared/kinds.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Random and meaningless to the reader. A counter would let a guest count changes. */
export function newOpaqueValue(): string {
  return crypto.randomUUID();
}

/** Never read the current marker here. That alone would bring the conflicts back. */
export async function changeMarker(ctx: MutationCtx, shareId: Id<"shares">): Promise<void> {
  const committedAt = ctx.db.vars.commitTs;
  await ctx.db.insert("shareMarkers", { shareId, value: newOpaqueValue(), committedAt });
}

/**
 * Tells every guest link that shows this wish that its availability changed. Links that do not
 * show it stay untouched, and so do recipient links, which must never react to a reservation.
 */
export async function announceAvailability(ctx: MutationCtx, wishId: Id<"wishes">): Promise<void> {
  const selections = await ctx.db
    .query("shareSelections")
    .withIndex("by_wish", (q) => q.eq("wishId", wishId))
    .collect();
  for (const selection of selections) {
    if (selection.optionIds.length === 0) continue;
    const share = await ctx.db.get("shares", selection.shareId);
    if (share?.state === "active" && share.role === "guest") await changeMarker(ctx, share._id);
  }
}

/** The links of a list that were not turned off, whether or not they work at the moment. */
export const sharesOf = (ctx: MutationCtx, listId: Id<"lists">): Promise<Doc<"shares">[]> =>
  ctx.db
    .query("shares")
    .withIndex("by_list_and_state", (q) => q.eq("listId", listId).eq("state", "active"))
    .collect();

/** Tells everyone with a link, including the recipient, that the list itself was edited. */
export async function announceEdit(ctx: MutationCtx, listId: Id<"lists">): Promise<void> {
  for (const share of await sharesOf(ctx, listId)) await changeMarker(ctx, share._id);
}

/** Whether its organiser wants people to open it. */
export const isCurrent = ({ state, expiresAt }: Doc<"shares">, now: number) =>
  state === "active" && (expiresAt === null || expiresAt > now);

/** Whether guests can open it. */
export const isWorking = (share: Doc<"shares">, now: number) =>
  isCurrent(share, now) && !share.suspended;

/** What a link shows for one wish. */
export type Selected = Pick<Doc<"shareSelections">, "optionIds" | "offerIds">;
export type SelectedWish = Selected & { wishId: Id<"wishes"> };

/** Everything that the organiser approved for a wish, whether or not it is within the cap now. */
export const approvedBy = ({ optionIds, offerIds, held }: Doc<"shareSelections">): Selected => ({
  optionIds: [...optionIds, ...(held?.optionIds ?? [])],
  offerIds: [...offerIds, ...(held?.offerIds ?? [])],
});

/**
 * An option as a link shows it: with the shops that were approved, and nothing beyond its cap. Null
 * if the link does not show it.
 */
export function onLink(
  { cap = null }: Pick<Doc<"shares">, "cap">,
  kind: Kind,
  option: Doc<"options"> | null,
  { optionIds, offerIds }: { optionIds: string[]; offerIds: string[] },
): Doc<"options"> | null {
  if (!option || !optionIds.includes(option._id)) return null;
  const offers = option.offers.filter(({ id }) => offerIds.includes(id));
  return withinCap(kind, { ...option, offers }, cap);
}

/**
 * Divides what was approved for a wish into what the link shows and what its cap holds back. What
 * no longer exists is in neither. A shop link counts only together with its option.
 */
export function divide(
  share: Pick<Doc<"shares">, "cap">,
  kind: Kind,
  options: Doc<"options">[],
  approved: { optionIds: string[]; offerIds: string[] },
): { shown: Selected; held: Selected } {
  const shown: Selected = { optionIds: [], offerIds: [] };
  const held: Selected = { optionIds: [], offerIds: [] };
  for (const option of options) {
    if (!approved.optionIds.includes(option._id)) continue;
    const visible = onLink(share, kind, option, approved);
    (visible ? shown : held).optionIds.push(option._id);
    for (const { id } of option.offers) {
      if (!approved.offerIds.includes(id)) continue;
      const isVisible = visible?.offers.some((offer) => offer.id === id) ?? false;
      (isVisible ? shown : held).offerIds.push(id);
    }
  }
  return { shown, held };
}

type NewShare = Omit<WithoutSystemFields<Doc<"shares">>, "state" | "version">;

export async function insertShare(
  ctx: MutationCtx,
  share: NewShare,
  wishes: SelectedWish[],
): Promise<Id<"shares">> {
  const fields = { ...share, state: "active" as const, version: 1 };
  const shareId = await ctx.db.insert("shares", fields);
  await selectOptions(ctx, shareId, wishes);
  return shareId;
}

/** Makes a link show exactly these wishes and options, which are all within its cap. */
export async function selectOptions(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  wishes: SelectedWish[],
): Promise<void> {
  const old = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", shareId))
    .collect();
  const gone = old.filter((selection) => !wishes.some(({ wishId }) => wishId === selection.wishId));
  // A new link needs its first marker, whatever it shows.
  let changed = old.length === 0;
  for (const wish of [...gone.map(({ wishId }) => ({ wishId, ...nothing })), ...wishes]) {
    const selection = old.find(({ wishId }) => wishId === wish.wishId);
    if (await place(ctx, shareId, selection, wish)) changed = true;
  }
  if (changed) await changeMarker(ctx, shareId);
}

/** Makes a link show exactly this much of one wish, and nothing of it if no option is selected. */
export async function selectWish(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  wish: SelectedWish,
): Promise<void> {
  const old = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", shareId).eq("wishId", wish.wishId))
    .unique();
  if (await place(ctx, shareId, old, wish)) await changeMarker(ctx, shareId);
}

export const nothing: Selected = { optionIds: [], offerIds: [] };
const shows = ({ optionIds }: Selected) => optionIds.length > 0;
/** Left out of the row if there is nothing in it. */
const ifAny = (held: Selected) =>
  held.optionIds.length + held.offerIds.length > 0 ? held : undefined;

/** An idea with everything that belongs to it. */
export const allOf = (options: Doc<"options">[]): Selected => ({
  optionIds: options.map(({ _id }) => _id),
  offerIds: options.flatMap(({ offers }) => offers.map(({ id }) => id)),
});

/**
 * Nobody should feel asked for more than the highest price of their link. So what everyone can chip
 * in for only goes on a link like that if the organiser puts it there.
 */
export const isUsual = ({ cap = null }: Pick<Doc<"shares">, "cap">, kind: Kind) =>
  cap === null || kind !== "contribution";

/**
 * Puts a new idea on links. What costs too much for one of them waits, and joins once it doesn't.
 * That is how an idea without a price gets there, too.
 */
export async function joinLinks(
  ctx: MutationCtx,
  shares: Doc<"shares">[],
  { wishId, kind }: { wishId: Id<"wishes">; kind: Kind },
  options: Doc<"options">[],
): Promise<void> {
  for (const share of shares) {
    const { shown, held } = divide(share, kind, options, allOf(options));
    const view = newOpaqueValue();
    const row = { shareId: share._id, wishId, ...shown, held: ifAny(held), view };
    await ctx.db.insert("shareSelections", row);
    await ctx.db.patch("wishes", wishId, { wasShared: true });
    if (shows(shown)) await changeMarker(ctx, share._id);
  }
}

/**
 * A link that follows the list shows everything that was not left out. What is not on it now only
 * because of its highest price counts as new, so it joins once its price is low enough.
 */
export async function holdRest(
  ctx: MutationCtx,
  share: Doc<"shares">,
  kind: Kind,
  wishId: Id<"wishes">,
  options: Doc<"options">[],
): Promise<void> {
  const { shown, held } = divide(share, kind, options, allOf(options));
  const waiting = ifAny(held);
  if (!waiting) return;
  const row = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", share._id).eq("wishId", wishId))
    .unique();
  if (row) await ctx.db.patch("shareSelections", row._id, { held: waiting });
  // Otherwise the organiser took it off.
  else if (!shows(shown)) {
    const view = newOpaqueValue();
    await ctx.db.insert("shareSelections", {
      shareId: share._id,
      wishId,
      ...nothing,
      held: waiting,
      view,
    });
  }
}
const isSame = (a: Selected, b: Selected) =>
  haveSameItems(a.optionIds, b.optionIds) && haveSameItems(a.offerIds, b.offerIds);
const haveSameItems = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

/**
 * Replaces what the organiser approved for one wish on a link, including whatever the cap held
 * back. Answers whether anyone with the link can see a difference.
 */
async function place(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  old: Doc<"shareSelections"> | null | undefined,
  { wishId, ...selected }: SelectedWish,
): Promise<boolean> {
  if (!shows(selected)) {
    if (old) await ctx.db.delete("shareSelections", old._id);
    return old ? shows(old) : false;
  }
  const isNews = !old || !isSame(old, selected);
  const view = isNews ? newOpaqueValue() : old.view;
  if (old) await ctx.db.patch("shareSelections", old._id, { ...selected, held: undefined, view });
  else {
    await ctx.db.insert("shareSelections", { shareId, wishId, ...selected, view });
    await ctx.db.patch("wishes", wishId, { wasShared: true });
  }
  return isNews;
}

/**
 * Works out again what a link shows of a wish that was edited. It invalidates what guests have
 * loaded, unless the link showed nothing of it before and still doesn't. Something new only joins
 * if it is within the cap. Otherwise it would come later, when nobody expects it any more, unless
 * the link follows the list.
 */
export async function refreshSelection(
  ctx: MutationCtx,
  selection: Doc<"shareSelections">,
  { kind }: Doc<"wishes">,
  options: Doc<"options">[],
  added: Selected = nothing,
): Promise<void> {
  const share = (await ctx.db.get("shares", selection.shareId))!;
  const old = approvedBy(selection);
  const { shown, held } = divide(share, kind, options, {
    optionIds: [...old.optionIds, ...added.optionIds],
    offerIds: [...old.offerIds, ...added.offerIds],
  });
  const stillHeld: Selected = share.follows
    ? held
    : {
        optionIds: held.optionIds.filter((id) => old.optionIds.includes(id)),
        offerIds: held.offerIds.filter((id) => old.offerIds.includes(id)),
      };
  await ctx.db.patch("shareSelections", selection._id, {
    ...shown,
    held: ifAny(stillHeld),
    view: newOpaqueValue(),
  });
  if (shows(selection) || shows(shown)) await changeMarker(ctx, share._id);
}
