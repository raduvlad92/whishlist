/** The same items with one of them directly in front of another, or at the end. */
export function moveBefore<T>(items: T[], item: T, before: T | null): T[] {
  if (item === before) return items;
  const others = items.filter((other) => other !== item);
  const index = before === null ? others.length : others.indexOf(before);
  return [...others.slice(0, index), item, ...others.slice(index)];
}
