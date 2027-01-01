import { v } from "convex/values";
import { isHeld, nextState } from "../../shared/commitments.ts";
import type { MyGifts, Receipt } from "../../shared/contracts.ts";
import { textsToRead } from "../../shared/translations.ts";
import { internalMutation, internalQuery } from "../_generated/server";
import { forgetContact } from "../lib/contacts.ts";
import { changeTotal, getGoal } from "../lib/pledges.ts";
import { freeSlot } from "../lib/slots.ts";
import { type Source, translationOf } from "../lib/translations.ts";
import { language } from "../lib/validators.ts";
import { mailSettings } from "../mail/settings.ts";
import { findSession, type HeldGift, heldGifts, openOwn } from "./access.ts";
import {
  amend,
  amended,
  beginChange,
  changeArgs,
  type ChangeResult,
  conflict,
} from "./attempts.ts";

const agreedIn = ({ wishId, receipt }: HeldGift): Source => ({
  of: wishId,
  texts: textsToRead([
    receipt.wishTitle,
    receipt.optionLabel,
    ...receipt.terms.map(({ text }) => text),
  ]),
});

/** Gifts this browser has taken on, newest first. Works even after their links were turned off. */
export const mine = internalQuery({
  args: { sessionDigest: v.union(v.string(), v.null()), language, now: v.number() },
  handler: async (ctx, { sessionDigest, language, now }): Promise<MyGifts> => {
    const session = sessionDigest && (await findSession(ctx, sessionDigest, now));
    const gifts = session ? await heldGifts(ctx, session, now) : [];
    // Those of the list that they saw, which are there as long as the idea says the same.
    const { texts } = await translationOf(ctx, language, gifts.map(agreedIn));
    const receipts = gifts.map(({ receipt }) => receipt);
    return { receipts, texts, canAsk: mailSettings() !== null };
  },
});

/** Confirms, undoes or releases one gift, takes a pledge back, or puts away a cancelled one. */
export const change = internalMutation({
  args: {
    ...changeArgs,
    action: v.union(v.literal("confirm"), v.literal("undo"), v.literal("release")),
  },
  handler: async (ctx, { action, ...args }): Promise<ChangeResult> => {
    const begun = await beginChange(ctx, args, action);
    if ("answer" in begun) return begun.answer;
    const { receipt, commitment } = begun.edit;
    const { wishId, pledged } = commitment;
    const state = nextState(receipt.state, action);
    // Nobody buys a part of something. Whether it was paid is not for this app to know.
    const isPossible = pledged === undefined || action === "release";
    if (!state || !isPossible) return conflict("receipt_changed");

    // Whose it was is nobody's business any more.
    await amend(
      ctx,
      begun.edit,
      state === "released" ? { state, guestName: undefined } : { state },
    );
    if (state === "released") await forgetContact(ctx, commitment._id);
    // Other guests see "covered" for a bought gift and a reserved one alike, so only a release is
    // news to them. Telling them about the rest would give away that something happened.
    if (state === "released" && isHeld(receipt.state)) {
      if (pledged === undefined) await freeSlot(ctx, wishId, commitment._id);
      else await changeTotal(ctx, await getGoal(ctx, wishId), -pledged);
    }
    return amended(ctx, begun.edit);
  },
});

/**
 * Leaves a name for the organiser, or takes it back. Other guests never see it, so nothing changes
 * for them. It does not count as a new version of the receipt either, because the gift is the same.
 */
export const name = internalMutation({
  args: { sessionDigest: v.string(), receiptId: v.string(), name: v.union(v.string(), v.null()) },
  handler: async (ctx, { name, ...whose }): Promise<Receipt | null> => {
    const held = await openOwn(ctx, whose, Date.now());
    if (!held || held.receipt.readOnly || !isHeld(held.receipt.state)) return null;
    const { commitmentId, receipt } = held;
    await ctx.db.patch("commitments", commitmentId, { guestName: name ?? undefined });
    return { ...receipt, guestName: name };
  },
});
