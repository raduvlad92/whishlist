/** What an organiser picked for a link: option IDs by wish ID. */
export type Selection = Record<string, string[]>;

type Selectable = { id: string; options: { id: string }[] };

/** Exactly what a link with this selection shows. A wish without a selected option stays off it. */
export function selectedWishes<Wish extends Selectable>(
  wishes: Wish[],
  selection: Selection,
): Wish[] {
  return wishes.flatMap((wish) => {
    const options = wish.options.filter(({ id }) => selection[wish.id]?.includes(id));
    return options.length > 0 ? [{ ...wish, options }] : [];
  });
}
