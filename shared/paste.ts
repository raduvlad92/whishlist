import { parseShopLink } from "./shopLink.ts";

/** One thing found in pasted text. */
export type Pasted = {
  /** Everything that belongs to it, as it was pasted. Reading this again gives the same result. */
  text: string;
  /** A suggestion, empty if there is nothing to go by. */
  title: string;
  /** Checked and cleaned if we can use it, otherwise as it was pasted. Empty if there is none. */
  url: string;
};

const LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,}\/.)/i;
const MAX_TITLE = 120;

/**
 * Finds the links in anything people paste: one link, a list or a whole message. A line without a
 * link is returned too, so that nothing disappears without the organiser noticing.
 */
export function readPaste(text: string): Pasted[] {
  return text
    .replace(/([,;|])(?=https?:\/\/)/gi, "$1 ")
    .split(/\r?\n/)
    .flatMap(readLine);
}

function readLine(line: string): Pasted[] {
  const found: { words: string[]; url: string }[] = [];
  let words: string[] = [];
  for (const word of line.split(/\s+/).filter(Boolean)) {
    const link = withoutPunctuation(word);
    words.push(word);
    if (!LINK.test(link)) continue;
    found.push({ words, url: parseShopLink(link) ?? link });
    words = [];
  }
  const last = found.at(-1);
  if (last) last.words.push(...words);
  else if (words.length > 0) found.push({ words, url: "" });

  return found.map(({ words, url }) => {
    const spoken = words.filter((word) => !LINK.test(withoutPunctuation(word)));
    const title = asTitle(spoken.join(" ")) || (url && titleFromLink(url));
    return { text: words.join(" "), title, url };
  });
}

/** Links in a sentence are often followed by a full stop or stand in brackets. */
function withoutPunctuation(word: string): string {
  const link = word.replace(/^[<("'[“„]+/, "").replace(/[>"'\],.;:!?”“]+$/, "");
  return link.includes("(") ? link : link.replace(/\)+[.,;:!?]*$/, "");
}

const asTitle = (text: string) =>
  text
    .replace(/^(?:[-*•–—]|\d{1,2}[.)])\s+/, "")
    .replace(/[\s:|,;–—-]+$/, "")
    .slice(0, MAX_TITLE)
    .trim();

/** Many shops put the product's name in the address, such as "/lego-city-fire-station-60320". */
export function titleFromLink(url: string): string {
  const link = parseShopLink(url);
  if (!link) return "";
  for (const part of new URL(link).pathname.split("/").reverse()) {
    const words = decode(part)
      .replace(/\.(?:html?|php|aspx?)$/i, "")
      .split(/[-_+\s]+/)
      // Numbers this long identify the product for the shop and mean nothing to people.
      .filter((word) => word && !/\d{6}/.test(word));
    const isName = words.filter((word) => /^\p{L}{2,}$/u.test(word)).length >= 2;
    if (!isName || words.some((word) => /[^\p{L}\p{M}\p{N}.,'’&]/u.test(word))) continue;
    const name = words.join(" ");
    return asTitle(name[0]!.toUpperCase() + name.slice(1));
  }
  return "";
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return "";
  }
}

/** More characters than anyone types at once. */
const PASTED = 8;

/**
 * Whether what is new in a field arrived all at once, because someone pasted it or the browser
 * filled it in. It may have taken the place of something else.
 */
export function isPasted(text: string, before: string): boolean {
  const shorter = Math.min(text.length, before.length);
  let start = 0;
  while (start < shorter && text[start] === before[start]) start++;
  let end = 0;
  while (end < shorter - start && text.at(-1 - end) === before.at(-1 - end)) end++;
  return text.length - start - end > PASTED;
}
