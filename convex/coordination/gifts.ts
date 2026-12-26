import { v } from "convex/values";
import { type CommitmentState, isHeld } from "../../shared/commitments.ts";
import type { Progress } from "../../shared/contracts.ts";
import type { Kind } from "../../shared/kinds.ts";
import type { Price } from "../../shared/money.ts";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, query, type QueryCtx } from "../_generated/server";
import { happened } from "../lib/happened.ts";
import { changeTotal, getGoal, progressOf } from "../lib/pledges.ts";
import { freeSlot, getSlot } from "../lib/slots.ts";
import { listedWishes } from "../lib/wishes.ts";
import { findOwnList, requireEditableList } from "../owner/account.ts";
import { refuse } from "../owner/input.ts";

/**
 * What guests chose, for an organiser who has agreed to see it. The app asks every time before it
 * calls any of this, and no other page of the organiser's reads these tables.
 */

/** A reservation that is older and still not bought may have been forgotten. */
const LATE = 7 * 24 * 60 * 60 * 1000;
/** Ideas that were removed after somebody chose them. */
const MAX_WITHDRAWN = 200;

type Taken = {
  id: Id<"commitments">;
  revision: number;
  /** As it was called when the guest chose it. */
  wishTitle: string;
  optionLabel: string;
  /** Only for a contribution. */
  amount: Price | null;
  /** Null unless the guest left one. */
  name: string | null;
  state: CommitmentState;
  isLate: boolean;
};

type Overview = {
  id: Id<"wishes">;
  title: string;
  kind: Kind;
  withdrawn: boolean;
  /** Only for a contribution. */
  progress: Progress | null;
  /** At most one for a gift. Says who chose it only if they wanted that. */
  taken: Taken[];
};

function describe({ _id, ...commitment }: Doc<"commitments">, now: number): Taken {
  const { revision, snapshot, pledged, guestName: name = null, state, _creationTime } = commitment;
  const { wishTitle, optionLabel, price } = snapshot;
  const amount = pledged !== undefined && price ? { ...price, amountMinor: pledged } : null;
  // Whether a pledge was paid is not for this app to know, so it can't be late either.
  const isLate = !amount && state === "reserved" && _creationTime + LATE <= now;
  return { id: _id, revision, wishTitle, optionLabel, amount, name, state, isLate };
}

async function takenOf(ctx: QueryCtx, wish: Doc<"wishes">): Promise<Doc<"commitments">[]> {
  if (wish.kind !== "contribution") {
    const { commitmentId } = await getSlot(ctx, wish._id);
    const commitment = commitmentId && (await ctx.db.get("commitments", commitmentId));
    return commitment ? [commitment] : [];
  }
  const commitments = await ctx.db
    .query("commitments")
    .withIndex("by_wish", (q) => q.eq("wishId", wish._id))
    .collect();
  return commitments.filter(({ state }) => isHeld(state));
}

async function overview(ctx: QueryCtx, wish: Doc<"wishes">, now: number): Promise<Overview> {
  const { _id: id, title, kind, state } = wish;
  const progress = kind === "contribution" ? progressOf(await getGoal(ctx, id)) : null;
  const taken = (await takenOf(ctx, wish)).map((commitment) => describe(commitment, now));
  return { id, title, kind, withdrawn: state === "withdrawn", progress, taken };
}

/** Counts that an organiser agreed to see it, without keeping who, or on which list. */
export const reveal = mutation({
  args: { listId: v.string() },
  handler: async (ctx, { listId }): Promise<null> => {
    const list = await findOwnList(ctx, listId);
    if (list) await happened(ctx, "reveals", list._id);
    return null;
  },
});

/** Every idea on the list, and removed ones that somebody still has. */
export const review = query({
  args: { listId: v.string() },
  handler: async (ctx, { listId }): Promise<Overview[] | null> => {
    const list = await findOwnList(ctx, listId);
    if (!list) return null;
    const withdrawn = await ctx.db
      .query("wishes")
      .withIndex("by_list_and_state_and_order", (q) =>
        q.eq("listId", list._id).eq("state", "withdrawn"),
      )
      .take(MAX_WITHDRAWN);
    const now = Date.now();
    const wishes = [...(await listedWishes(ctx, list._id)), ...withdrawn];
    const all = await Promise.all(wishes.map((wish) => overview(ctx, wish, now)));
    return all.filter((wish) => !wish.withdrawn || wish.taken.length > 0);
  },
});

/**
 * Ends somebody's reservation or pledge, so that others can have it. The app never does this by
 * itself, because the guest may have bought it already. For the same reason, something that was
 * marked as bought can't be cancelled at all. The guest finds out on their next visit.
 */
export const cancel = mutation({
  args: { commitmentId: v.string(), revision: v.number() },
  handler: async (ctx, { commitmentId, revision }): Promise<null> => {
    const id = ctx.db.normalizeId("commitments", commitmentId);
    const commitment = id && (await ctx.db.get("commitments", id));
    const wish = commitment && (await ctx.db.get("wishes", commitment.wishId));
    if (!wish) throw refuse("not_found");
    await requireEditableList(ctx, wish.listId);
    const { _id, state, pledged } = commitment;
    if (state !== "reserved" || commitment.revision !== revision) throw refuse("conflict");
    await ctx.db.patch("commitments", _id, { state: "cancelled", revision: revision + 1 });
    if (pledged === undefined) await freeSlot(ctx, wish._id, _id);
    else await changeTotal(ctx, await getGoal(ctx, wish._id), -pledged);
    return null;
  },
});
