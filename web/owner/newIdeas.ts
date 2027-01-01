import type { OwnList, OwnWish } from "./ListPage.tsx";

/**
 * The ideas on each list that somebody has already decided about: show them to others, or keep them
 * private. Whatever is missing here is new, however it got on the list. Lasts until a reload.
 */
const decided = new Map<string, Set<string>>();

/** Ideas that came to the list while the organiser was here, and that still may need a link. */
export function newIdeas({ id, wishes }: OwnList): OwnWish[] {
  const known = decided.get(id);
  return known ? wishes.filter((wish) => !known.has(wish.id)) : [];
}

export function decideAbout({ id }: OwnList, wishes: Pick<OwnWish, "id">[]) {
  const known = decided.get(id) ?? new Set();
  for (const wish of wishes) known.add(wish.id);
  decided.set(id, known);
}

/** On a first look at a list, everything on it has been there before. */
export function startWith(list: OwnList) {
  if (!decided.has(list.id)) decideAbout(list, list.wishes);
}

/** The next person to sign in here has other lists. */
export const forgetNewIdeas = () => decided.clear();
