/** What an organiser picked for a link: the IDs of options and of shop links. */
export type Selection = string[];

type Selectable = { options: { id: string; offers: { id: string }[] }[] };

/**
 * Exactly what a link with this selection shows. A wish without a selected option stays off it, and
 * so does a shop link whose option is not selected.
 */
export function selectedWishes<Wish extends Selectable>(
  wishes: Wish[],
  selection: Selection,
): Wish[] {
  const selected = ({ id }: { id: string }) => selection.includes(id);
  return wishes.flatMap((wish) => {
    const options = wish.options
      .filter(selected)
      .map((option) => ({ ...option, offers: option.offers.filter(selected) }));
    return options.length > 0 ? [{ ...wish, options }] : [];
  });
}
