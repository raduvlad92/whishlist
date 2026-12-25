export const CURRENCIES = ["EUR", "RON", "GBP", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Amounts are always whole minor units, such as cents. Never store or compare a decimal. */
export type Price = { amountMinor: number; currency: Currency };

export function formatPrice(price: Price, locale: string): string {
  const format = new Intl.NumberFormat(locale, { style: "currency", currency: price.currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(price.amountMinor / 10 ** digits);
}
