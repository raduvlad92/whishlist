/** Two spellings with the same key are the same tag. */
export const tagKey = (tag: string) => tag.toLowerCase();

/** Every tag once, in the spelling that comes first. */
export function uniqueTags(tags: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const tag of tags) if (!byKey.has(tagKey(tag))) byKey.set(tagKey(tag), tag);
  return [...byKey.values()];
}

/** Reads tags typed with commas between them. */
export const readTags = (text: string): string[] =>
  uniqueTags(
    text
      .split(",")
      .map((tag) => tag.trim().replace(/\s+/g, " "))
      .filter(Boolean),
  );
