import { v } from "convex/values";
import { type EditedIdea, isMaterial, isSamePrice, type LinkAnswer } from "../../shared/edits.ts";
import { moveBefore } from "../../shared/order.ts";
import { LIMITS, type WishInput, wishInput } from "../../shared/wishes.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, type MutationCtx, type QueryCtx } from "../_generated/server";
import { withSeen } from "../lib/seen.ts";
import { approvedBy, isCurrent, sharesOf } from "../lib/shares.ts";
import { keepTranslations, sourceOf } from "../lib/translations.ts";
import { copies, kind, offer, pictureId, price, terms } from "../lib/validators.ts";
import {
  announceMove,
  insertWish,
  listedWishes,
  optionsOf,
  refreshLinks,
  removeFromLinks,
  saveOptions,
  selectionsOf,
  wasShared,
} from "../lib/wishes.ts";
import { requireEditableList } from "./account.ts";
import { check, refuse, refuseMore } from "./input.ts";
import { changePicture, release } from "./pictures.ts";

const wishFields = v.object({
  kind,
  title: v.string(),
  note: v.union(v.string(), v.null()),
  mostWanted: v.boolean(),
  terms,
  tags: v.array(v.string()),
  copies: v.optional(copies),
  options: v.array(
    v.object({
      id: v.union(v.string(), v.null()),
      label: v.string(),
      price: v.union(price, v.null()),
      offers: v.array(offer.omit("id", "seenAt").extend({ id: v.union(v.string(), v.null()) })),
    }),
  ),
});

export const add = mutation({
  args: {
    listId: v.string(),
    wish: wishFields,
    pictureId,
    /** Which links show it. The others do what they do by themselves. */
    links: v.optional(v.array(v.object({ shareId: v.string(), shown: v.boolean() }))),
  },
  handler: async (ctx, { listId, wish, pictureId = null, links }): Promise<Id<"wishes">> => {
    const list = await requireEditableList(ctx, listId);
    if ((await listedWishes(ctx, list._id)).length >= LIMITS.wishesPerList) {
      throw refuseMore("wishesPerList");
    }
    const checked = await withSeen(ctx, list.accountId, check(wishInput, wish));
    const wishId = await insertWish(ctx, list._id, checked, links);
    await changePicture(ctx, list.accountId, null, pictureId, (picture) =>
      ctx.db.patch("wishes", wishId, { picture }),
    );
    return wishId;
  },
});

export async function requireWish(
  ctx: QueryCtx,
  wishId: string,
  /** The version the organiser was looking at, if it matters. */
  revision?: number,
): Promise<Doc<"wishes">> {
  const id = ctx.db.normalizeId("wishes", wishId);
  const wish = id && (await ctx.db.get("wishes", id));
  if (!wish || wish.state !== "listed") throw refuse("not_found");
  await requireEditableList(ctx, wish.listId);
  if (revision !== undefined && wish.revision !== revision) throw refuse("conflict");
  return wish;
}

export const update = mutation({
  args: {
    wishId: v.string(),
    revision: v.number(),
    wish: wishFields,
    pictureId,
    /** Which links show the change. Only needed for those that it matters to. */
    links: v.optional(
      v.array(
        v.object({
          shareId: v.string(),
          shown: v.boolean(),
          added: v.array(v.object({ option: v.number(), offer: v.union(v.number(), v.null()) })),
        }),
      ),
    ),
  },
  /** Answers which idea it is now, because it can be another one. */
  handler: async (ctx, { links = [], pictureId, ...args }): Promise<Id<"wishes">> => {
    const wish = await requireWish(ctx, args.wishId, args.revision);
    const { accountId } = (await ctx.db.get("lists", wish.listId))!;
    const edited = await withSeen(ctx, accountId, check(wishInput, args.wish));
    const { options, ...fields } = edited;
    if (await wasShared(ctx, wish)) {
      if ((fields.kind === "contribution") !== (wish.kind === "contribution")) {
        return replace(ctx, wish, edited, pictureId, links);
      }
      // Refused whether or not anything was pledged. See convex/coordination/targets.ts.
      const [saved] = await optionsOf(ctx, wish._id);
      if (wish.kind === "contribution" && !isSamePrice(saved!.price, options[0]!.price)) {
        throw refuse("target_locked");
      }
      await checkAnswers(ctx, wish, edited, links);
    }
    await ctx.db.patch("wishes", wish._id, { ...fields, revision: wish.revision + 1 });
    if (pictureId !== undefined) {
      await changePicture(ctx, accountId, wish.picture, pictureId, (picture) =>
        ctx.db.patch("wishes", wish._id, { picture }),
      );
    }
    const added = await saveOptions(ctx, wish._id, options);
    await keepTranslations(ctx, sourceOf({ ...wish, ...fields }, options));
    await refreshLinks(ctx, wish._id, links, added);
    return wish._id;
  },
});

/**
 * One person can have a gift, and many can chip in, so nobody can have both of the same idea. If
 * somebody may have acted on it, the new one takes its place on the list and on its links, and the
 * old one is withdrawn. This says and does the same whether or not anybody had it.
 */
async function replace(
  ctx: MutationCtx,
  old: Doc<"wishes">,
  edited: WishInput,
  pictureId: string | null | undefined,
  answers: LinkAnswer[],
): Promise<Id<"wishes">> {
  const list = (await ctx.db.get("lists", old.listId))!;
  const { picture = null, order } = old;
  const shown = (await selectionsOf(ctx, old._id)).map(({ shareId }): string => shareId);
  const links = (await sharesOf(ctx, list._id)).map(({ _id: shareId }) => {
    const answer = answers.find((one) => one.shareId === shareId);
    return { shareId, shown: answer?.shown ?? shown.includes(shareId) };
  });
  await retire(ctx, old);
  const wishId = await insertWish(ctx, list._id, { ...edited, picture }, links);
  await ctx.db.patch("wishes", wishId, { order });
  if (pictureId !== undefined) {
    await changePicture(ctx, list.accountId, picture, pictureId, (changed) =>
      ctx.db.patch("wishes", wishId, { picture: changed }),
    );
  }
  return wishId;
}

/** Takes a wish off the list and every link. */
async function retire(ctx: MutationCtx, { _id, revision }: Doc<"wishes">): Promise<void> {
  const gone = { state: "withdrawn" as const, picture: null };
  await ctx.db.patch("wishes", _id, { ...gone, revision: revision + 1 });
  await removeFromLinks(ctx, _id);
}

/** Every link that shows something else after this edit needs an answer from the organiser. */
async function checkAnswers(
  ctx: QueryCtx,
  wish: Doc<"wishes">,
  edited: EditedIdea,
  answers: LinkAnswer[],
): Promise<void> {
  const exists = ({ option, offer }: LinkAnswer["added"][number]) =>
    offer === null
      ? edited.options[option] !== undefined
      : edited.options[option]?.offers[offer] !== undefined;
  if (!answers.every(({ added }) => added.every(exists))) throw refuse("invalid");

  const options = await optionsOf(ctx, wish._id);
  const saved = { ...wish, options: options.map((option) => ({ ...option, id: option._id })) };
  for (const selection of await selectionsOf(ctx, wish._id)) {
    if (answers.some(({ shareId }) => shareId === selection.shareId)) continue;
    // Nobody sees it through this one, and before it works again, the organiser sees a preview.
    const share = await ctx.db.get("shares", selection.shareId);
    if (!share || share.follows || !isCurrent(share, Date.now())) continue;
    const { optionIds, offerIds } = approvedBy(selection);
    if (isMaterial(saved, edited, [...optionIds, ...offerIds])) throw refuse("links_changed");
  }
}

/**
 * Puts a wish directly in front of another one, or at the end. Its place is not part of what the
 * form edits, so this neither needs a revision nor changes it.
 */
export const move = mutation({
  args: { wishId: v.string(), before: v.union(v.string(), v.null()) },
  handler: async (ctx, { wishId, before }): Promise<null> => {
    const wish = await requireWish(ctx, wishId);
    const wishes = await listedWishes(ctx, wish.listId);
    const old = wishes.map(({ _id }): string => _id);
    if (before !== null && !old.includes(before)) throw refuse("not_found");
    const ids = moveBefore(old, wish._id, before);
    if (ids.every((id, index) => id === old[index])) return null;
    for (const { _id, order } of wishes) {
      const place = ids.indexOf(_id);
      if (order !== place) await ctx.db.patch("wishes", _id, { order: place });
    }
    await announceMove(ctx, wish._id);
    return null;
  },
});

/**
 * Takes a wish off every link. It is kept, because someone may have chosen it already and still
 * needs their receipt. The organiser is told the same thing either way.
 */
export const withdraw = mutation({
  args: { wishId: v.string(), revision: v.number() },
  handler: async (ctx, { wishId, revision }): Promise<null> => {
    const wish = await requireWish(ctx, wishId, revision);
    await retire(ctx, wish);
    if (wish.picture) await release(ctx, wish.picture.id);
    return null;
  },
});
