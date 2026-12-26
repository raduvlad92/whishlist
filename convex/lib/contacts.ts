import type { ReceiptMail } from "../../shared/contracts.ts";
import { maskAddress } from "../../shared/mail.ts";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Gift } from "../guest/access.ts";
import { mailSettings, unsealAddress } from "../mail/settings.ts";

/**
 * Email addresses that guests left with a gift. Only the guest and our emails ever have a use for
 * them, so nothing for organisers may read them.
 */

const DAY = 24 * 60 * 60 * 1000;
export const REMINDER_AFTER = 2 * DAY;

export const findContact = (
  ctx: QueryCtx,
  commitmentId: Id<"commitments">,
): Promise<Doc<"contacts"> | null> =>
  ctx.db
    .query("contacts")
    .withIndex("by_commitment", (q) => q.eq("commitmentId", commitmentId))
    .unique();

/** Whatever is still waiting to be sent there notices, see convex/mail/outbox.ts. */
export async function forgetContact(
  ctx: MutationCtx,
  commitmentId: Id<"commitments">,
): Promise<void> {
  const contact = await findContact(ctx, commitmentId);
  if (contact) await ctx.db.delete("contacts", contact._id);
}

/** Whether there would be something to remind of. Nobody buys a part of a contribution. */
export function isWorthReminding({ commitment, list }: Gift, moment: number): boolean {
  const day = new Date(moment).toISOString().slice(0, 10);
  return (
    commitment.state === "reserved" &&
    commitment.pledged === undefined &&
    list?.state === "active" &&
    (list.occasionDate === null || day <= list.occasionDate)
  );
}

/** For the guest who has the gift. */
export async function describeMail(ctx: QueryCtx, gift: Gift, now: number): Promise<ReceiptMail> {
  const contact = await findContact(ctx, gift.commitment._id);
  const isOn = mailSettings() !== null;
  const canRemind =
    isOn && (contact?.remindAt ?? null) === null && isWorthReminding(gift, now + REMINDER_AFTER);
  if (!contact) return { isOn, canRemind, contact: null };
  const { sealed, reference, remindAt } = contact;
  // Without the key it was sealed with, all that is left to do is delete it.
  const address = maskAddress((await unsealAddress(sealed)) ?? "…");
  return { isOn, canRemind, contact: { address, reference, remindAt } };
}
