import type { WithoutSystemFields } from "convex/server";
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

/** Tells everyone with a link, including the recipient, that the list itself was edited. */
export async function announceEdit(ctx: MutationCtx, listId: Id<"lists">): Promise<void> {
  const shares = await ctx.db
    .query("shares")
    .withIndex("by_list_and_state", (q) => q.eq("listId", listId).eq("state", "active"))
    .collect();
  for (const share of shares) await changeMarker(ctx, share._id);
}

/** What a link shows for one wish. */
export type Selected = Pick<Doc<"shareSelections">, "optionIds" | "offerIds">;
export type SelectedWish = Selected & { wishId: Id<"wishes"> };

/** The part of a selection that exists. A shop link counts only together with its option. */
export function existing(
  options: Doc<"options">[],
  selected: { optionIds: string[]; offerIds: string[] },
): Selected {
  const kept = options.filter(({ _id }) => selected.optionIds.includes(_id));
  const offerIds = kept.flatMap(({ offers }) => offers.map(({ id }) => id));
  return {
    optionIds: kept.map(({ _id }) => _id),
    offerIds: offerIds.filter((id) => selected.offerIds.includes(id)),
  };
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

/** Makes a link show exactly these wishes and options. */
export async function selectOptions(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  wishes: SelectedWish[],
): Promise<void> {
  const old = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", shareId))
    .collect();
  // A new link needs its first marker, whatever it shows.
  let changed = old.length === 0;
  for (const selection of old) {
    const wish = wishes.find(({ wishId }) => wishId === selection.wishId);
    if (wish && isSame(wish, selection)) continue;
    changed = true;
    if (!wish) await ctx.db.delete("shareSelections", selection._id);
    else await ctx.db.patch("shareSelections", selection._id, { ...wish, view: newOpaqueValue() });
  }
  for (const wish of wishes) {
    if (old.some(({ wishId }) => wishId === wish.wishId)) continue;
    changed = true;
    await addSelection(ctx, shareId, wish);
  }
  if (changed) await changeMarker(ctx, shareId);
}

async function addSelection(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  wish: SelectedWish,
): Promise<void> {
  await ctx.db.insert("shareSelections", { shareId, ...wish, view: newOpaqueValue() });
  await ctx.db.patch("wishes", wish.wishId, { wasShared: true });
}

const isSame = (a: Selected, b: Selected) =>
  haveSameItems(a.optionIds, b.optionIds) && haveSameItems(a.offerIds, b.offerIds);
const haveSameItems = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

/** Makes a link show exactly this much of one wish, and nothing of it if no option is selected. */
export async function selectWish(
  ctx: MutationCtx,
  shareId: Id<"shares">,
  { wishId, ...selected }: SelectedWish,
): Promise<void> {
  const old = await ctx.db
    .query("shareSelections")
    .withIndex("by_share_and_wish", (q) => q.eq("shareId", shareId).eq("wishId", wishId))
    .unique();
  if (old ? isSame(old, selected) : selected.optionIds.length === 0) return;
  if (old && selected.optionIds.length > 0) return setSelected(ctx, old, selected);
  if (old) await ctx.db.delete("shareSelections", old._id);
  else await addSelection(ctx, shareId, { wishId, ...selected });
  await changeMarker(ctx, shareId);
}

/** Changes what a link shows for one wish. It invalidates what guests have loaded. */
export async function setSelected(
  ctx: MutationCtx,
  selection: Doc<"shareSelections">,
  selected: Selected,
): Promise<void> {
  await ctx.db.patch("shareSelections", selection._id, { ...selected, view: newOpaqueValue() });
  await changeMarker(ctx, selection.shareId);
}
