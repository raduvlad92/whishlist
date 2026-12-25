import { withinCap } from "./caps.ts";
import type { Kind } from "./kinds.ts";
import type { Price } from "./money.ts";

/** What an organiser picked for a link: the IDs of options and of shop links. */
export type Selection = string[];

type Selectable = {
  kind: Kind;
  options: { id: string; price: Price | null; offers: { id: string; price: Price | null }[] }[];
};

/**
 * Exactly what a link with this selection shows. A wish without a selected option stays off it, and
 * so does a shop link whose option is not selected. The cap of the link comes on top.
 */
export function selectedWishes<Wish extends Selectable>(
  wishes: Wish[],
  selection: Selection,
  cap: Price | null,
): Wish[] {
  const selected = ({ id }: { id: string }) => selection.includes(id);
  return wishes.flatMap((wish) => {
    const options = wish.options
      .filter(selected)
      .map((option) => ({ ...option, offers: option.offers.filter(selected) }))
      .flatMap((option) => withinCap(wish.kind, option, cap) ?? []);
    return options.length > 0 ? [{ ...wish, options }] : [];
  });
}
