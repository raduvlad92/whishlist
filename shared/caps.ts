import type { Kind } from "./kinds.ts";
import type { Price } from "./money.ts";

/**
 * A link can have a cap: the highest price of anything it shows. It goes by the prices on the list,
 * so it knows nothing about shipping. Whatever has no price that can be compared is left out.
 */

type Option = { price: Price | null; offers: { price: Price | null }[] };
type Cap = Price | null;

/** Why something is not within a cap. */
export type Excess = "over" | "unpriced" | "other_currency";

function excessOf(price: Price | null, cap: Price): Excess | null {
  if (!price) return "unpriced";
  if (price.currency !== cap.currency) return "other_currency";
  return price.amountMinor > cap.amountMinor ? "over" : null;
}

/** Null if this shop may be shown. A shop without a price of its own has that of its option. */
export const offerExcess = (
  { price }: Option,
  offer: Option["offers"][number],
  cap: Cap,
): Excess | null => cap && excessOf(offer.price ?? price, cap);

/**
 * What a link with this cap shows of an option: the shops that are cheap enough, and no price that
 * is not. Null if nothing is left. An option that is sold somewhere needs one shop that fits, and
 * otherwise its own price counts.
 *
 * Contributions are never too expensive, because everyone decides how much to give.
 */
export function withinCap<T extends Option>(kind: Kind, option: T, cap: Cap): T | null {
  if (!cap || kind === "contribution") return option;
  const offers = option.offers.filter((offer) => !offerExcess(option, offer, cap));
  const price = excessOf(option.price, cap) ? null : option.price;
  const isLeft = option.offers.length > 0 ? offers.length > 0 : price !== null;
  return isLeft ? { ...option, price, offers } : null;
}

/** The reason to give for an option that `withinCap` leaves out. */
export function optionExcess(kind: Kind, option: Option, cap: Cap): Excess | null {
  if (!cap || withinCap(kind, option, cap)) return null;
  const { price, offers } = option;
  const reasons = (offers.length > 0 ? offers.map((offer) => offer.price ?? price) : [price]).map(
    (amount) => excessOf(amount, cap),
  );
  return (["over", "other_currency"] as const).find((one) => reasons.includes(one)) ?? "unpriced";
}
