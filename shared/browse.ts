import type { Kind, Term } from "./kinds.ts";
import type { Currency, Price } from "./money.ts";
import { shopHost } from "./shopLink.ts";
import { tagKey } from "./tags.ts";

/**
 * Searching, sorting and filtering ideas that someone can already see. It runs in the browser on
 * what is on the page, so it cannot find anything that a link leaves out.
 */

type Offer = { url: string; price: Price | null };
export type Idea = {
  kind?: Kind;
  title: string;
  note: string | null;
  mostWanted: boolean;
  terms?: Term[];
  options: { label: string; price: Price | null; offers: Offer[] }[];
  /** Only organisers have these. */
  tags?: string[];
  addedAt?: number;
  /** Who a private idea is for. */
  person?: string;
};

export type Sort = "list" | "wanted" | "newest" | "price";
export type Filter = {
  text: string;
  /** Null for any tag. */
  tag: string | null;
  /** The highest price that is still fine. */
  upTo: Price | null;
};

/** Makes "Büro", "buro" and "BÜRO" the same. */
const simplified = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss");

/** What an option costs, in every shop that sells it. */
export function pricesOf({ price, offers }: Idea["options"][number]): Price[] {
  const prices = offers.length === 0 ? [price] : offers.map((offer) => offer.price ?? price);
  return prices.filter((known) => known !== null);
}

function hasWords(idea: Idea, text: string): boolean {
  const { title, note, terms = [], options, tags = [], person } = idea;
  const wanted = terms.map((term) => term.text);
  const labels = options.map(({ label }) => label);
  const shops = options.flatMap(({ offers }) => offers.map(({ url }) => shopHost(url)));
  return containsWords(
    [title, note, person, ...wanted, ...labels, ...shops, ...tags].join("\n"),
    text,
  );
}

/** Every word has to appear somewhere, in any order. */
export function containsWords(content: string, text: string): boolean {
  const simple = simplified(content);
  return simplified(text)
    .split(/\s+/)
    .every((word) => simple.includes(word));
}

export function matches(idea: Idea, { text, tag, upTo }: Filter): boolean {
  if (tag !== null && !idea.tags?.some((other) => tagKey(other) === tagKey(tag))) return false;
  // Amounts in another currency say nothing about this limit, and neither does a missing one.
  if (upTo && !(leastFor(idea, upTo.currency) <= upTo.amountMinor)) return false;
  return hasWords(idea, text);
}

/** Infinite if there is no price in this currency. */
const cheapest = (options: Idea["options"], currency: Currency): number =>
  Math.min(
    ...options
      .flatMap(pricesOf)
      .filter((price) => price.currency === currency)
      .map(({ amountMinor }) => amountMinor),
  );

/** What someone has to spend at least. Any part of a contribution helps. */
function leastFor({ kind, options }: Idea, currency: Currency): number {
  const least = cheapest(options, currency);
  return kind === "contribution" && Number.isFinite(least) ? 0 : least;
}

export const hasPrice = ({ options }: Idea, currency: Currency) =>
  Number.isFinite(cheapest(options, currency));

/** Whether an option of a matching idea is known to cost more than someone wants to spend. */
export function isAbove(option: Idea["options"][number], upTo: Price | null): boolean {
  if (!upTo) return false;
  const lowest = cheapest([option], upTo.currency);
  return Number.isFinite(lowest) && lowest > upTo.amountMinor;
}

/** Whatever is equal keeps the order of the list. */
export function sorted<T extends Idea>(ideas: T[], sort: Sort, currency: Currency | null): T[] {
  const rank = (idea: T): number => {
    switch (sort) {
      case "wanted":
        return idea.mostWanted ? 0 : 1;
      case "newest":
        return -(idea.addedAt ?? 0);
      case "price":
        return currency ? cheapest(idea.options, currency) : 0;
      case "list":
        return 0;
    }
  };
  return ideas
    .map((idea) => ({ idea, rank: rank(idea) }))
    .sort((a, b) => (a.rank === b.rank ? 0 : a.rank - b.rank))
    .map(({ idea }) => idea);
}

/** The currencies of all prices, the most common one first. */
export function currenciesOf(ideas: Idea[]): Currency[] {
  const counts = new Map<Currency, number>();
  for (const { currency } of ideas.flatMap(({ options }) => options.flatMap(pricesOf))) {
    counts.set(currency, (counts.get(currency) ?? 0) + 1);
  }
  return [...counts].sort(([, a], [, b]) => b - a).map(([currency]) => currency);
}

/** Round amounts, in whole units of a currency, that people might want to spend. */
const ROUND = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1_000, 2_000, 5_000];

/** A limit that leaves fewer ideas than this is no help in choosing one. */
const ENOUGH = 3;

/** Up to three limits that each leave a different part of these ideas. */
export function budgetsFor(ideas: Idea[], currency: Currency | null): Price[] {
  if (!currency) return [];
  const amounts = ideas.map((idea) => leastFor(idea, currency)).filter(Number.isFinite);
  const within = (limit: number) => amounts.filter((amount) => amount <= limit).length;
  const useful = ROUND.map((units) => units * 100).filter((limit, index) => {
    const before = index === 0 ? 0 : within(ROUND[index - 1]! * 100);
    const left = within(limit);
    return left >= ENOUGH && left > before && left < amounts.length;
  });
  const last = useful.length - 1;
  const chosen = last < 3 ? useful : [useful[0]!, useful[Math.round(last / 2)]!, useful[last]!];
  return chosen.map((amountMinor) => ({ amountMinor, currency }));
}
