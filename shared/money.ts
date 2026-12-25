export const CURRENCIES = ["EUR", "RON", "GBP", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

/**
 * Amounts are always whole minor units, such as cents. Never store or compare a decimal. All
 * supported currencies have a hundred of them.
 */
export type Price = { amountMinor: number; currency: Currency };

/**
 * Reads an amount as people type it, such as "12", "12.50" or "12,50". Returns null for anything
 * unclear. "1.200" is twelve hundred to some and one point two to others, so we never guess.
 */
export function parseAmount(text: string): number | null {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const amountMinor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amountMinor > 0 ? amountMinor : null;
}

/** The opposite of `parseAmount`, for showing a saved price in a form. */
export function amountText({ amountMinor }: Price, locale: string): string {
  const minimumFractionDigits = amountMinor % 100 === 0 ? 0 : 2;
  const format = new Intl.NumberFormat(locale, { minimumFractionDigits, useGrouping: false });
  return format.format(amountMinor / 100);
}

export function formatPrice(price: Price, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency: price.currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(price.amountMinor / 10 ** digits);
}
