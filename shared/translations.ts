import type { Language } from "./languages.ts";

/**
 * What people write about ideas, in the language of whoever reads it. The original stays what counts:
 * a translation only belongs to exactly the text that it was made from.
 */

export type Translated = { from: string; to: string };

/** What a page needs to show ideas in another language. */
export type Translation = {
  language: Language;
  /** Only the texts that are different in it. */
  texts: Translated[];
  /** How many ideas have a text that was not translated so far. */
  missing: number;
};

/** What whoever asked for the missing ones should do after the answer. */
export type Next =
  /** That was all, or the rest is not possible at the moment. */
  | "nothing"
  /** Ask again, because it was too much for one time. */
  | "more"
  /** Somebody else has asked for the rest just now, so look again in a moment. */
  | "wait";

/** What the Worker gets to translate. */
export type Taken = {
  ideas: {
    id: string;
    /** Only whoever has it can bring the answer. An edit meanwhile makes it worthless. */
    ticket: string;
    texts: string[];
  }[];
  next: Next;
};

/** Numbers, sizes and links are the same in every language. */
export const hasWords = (text: string): boolean =>
  /\p{L}{2}/u.test(text.replace(/https?:\S+/g, ""));

/** All texts of an idea that can be translated, each of them once. */
export const textsToRead = (texts: (string | null)[]): string[] => [
  ...new Set(texts.flatMap((text) => (text !== null && hasWords(text) ? text : []))),
];

/** Turns a text into what somebody reads in its place. */
export type Reader = (text: string) => string;

/** Finds the translation of a text, or leaves it as it is. */
export function readerOf(texts: Translated[]): Reader {
  const known = new Map(texts.map(({ from, to }) => [from, to]));
  return (text) => known.get(text) ?? text;
}

type Texts = {
  title: string;
  note: string | null;
  terms: { text: string }[];
  options: { label: string }[];
};

/** An idea the way somebody reads it. */
export function ideaIn<T extends Texts>(read: Reader, idea: T): T {
  return {
    ...idea,
    title: read(idea.title),
    note: idea.note === null ? null : read(idea.note),
    terms: idea.terms.map((term) => ({ ...term, text: read(term.text) })),
    options: idea.options.map((option) => ({ ...option, label: read(option.label) })),
  };
}

type Agreed = { wishTitle: string; optionLabel: string; terms: { text: string }[] };

/** The same for something that a guest has chosen. */
export function giftIn<T extends Agreed>(read: Reader, gift: T): T {
  return {
    ...gift,
    wishTitle: read(gift.wishTitle),
    optionLabel: read(gift.optionLabel),
    terms: gift.terms.map((term) => ({ ...term, text: read(term.text) })),
  };
}
