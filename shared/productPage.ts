import { CURRENCIES, type Price } from "./money.ts";
import { SHOPS, type ProductPage } from "./shops.ts";

/**
 * Reads what a shop says about a product in the part of its page that is meant for machines. See
 * https://schema.org/Product. There is no guessing from the rest of the page: a price that we did
 * not find can be typed in, but a wrong one looks right.
 */
export type Product = {
  title: string;
  price: Price | null;
  /** It costs different amounts, such as in different sizes, and the link does not say which. */
  hasSeveralPrices: boolean;
};

type Data = { [key: string]: unknown };

const MAX_TITLE = 120;

/** Null if the page is not about exactly one product, or about another one than the link is. */
export function readProduct(html: string, page: ProductPage, today: string): Product | null {
  const products = structuredData(html).filter((data) => isA(data, "Product", "ProductGroup"));
  const [product] = products;
  if (!product || products.length > 1 || !isSameVariant(product, page)) return null;
  const title = titleOf(product, "hasBrandApart" in SHOPS[page.shop]);
  if (!title) return null;
  return { title, ...priceOf(product, page, today) };
}

function structuredData(html: string): Data[] {
  const scripts = html.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json\b[^>]*>(.*?)<\/script/gis,
  );
  return [...scripts].flatMap(([, json]) => {
    try {
      return listOf(JSON.parse(json!)).flatMap((data) => [data, ...listOf(data["@graph"])]);
    } catch {
      return [];
    }
  });
}

/** Wherever there can be several of something, a single one often stands without a list. */
const listOf = (value: unknown): Data[] =>
  (Array.isArray(value) ? value : [value]).filter((item) => typeof item === "object" && item);

const isA = (data: Data, ...types: string[]) =>
  [data["@type"]].flat().some((type) => types.includes(String(type).replace(/^.*\//, "")));

/** A shop that no longer has a variant shows another one instead. */
function isSameVariant({ url }: Data, page: ProductPage): boolean {
  const wanted = variantIn(page.address, page);
  const shown = variantIn(url, page);
  return !wanted || !shown || wanted === shown;
}

/** What an address says about the variant, as in "?size=116". */
function variantIn(address: unknown, { shop }: ProductPage): string | null {
  const info = SHOPS[shop];
  if (typeof address !== "string" || !("variant" in info)) return null;
  return new URLSearchParams(address.split("?")[1]).get(info.variant);
}

function titleOf({ name, brand }: Data, hasBrandApart: boolean): string {
  const title = plain(name);
  const maker = hasBrandApart ? plain(listOf(brand)[0]?.["name"] ?? brand) : "";
  const isNamed = title.toLowerCase().startsWith(maker.toLowerCase());
  return shortened(title && !isNamed ? `${maker} ${title}` : title);
}

function shortened(title: string): string {
  if (title.length <= MAX_TITLE) return title;
  const start = title.slice(0, MAX_TITLE + 1);
  const end = start.lastIndexOf(" ");
  return start.slice(0, end > MAX_TITLE / 2 ? end : MAX_TITLE).replace(/[\s,;:|–—-]+$/, "");
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Some shops write their names for a page and not for a machine. */
function plain(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi, (all, decimal, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? all;
      return String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16));
    })
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();
}

function priceOf(product: Data, page: ProductPage, today: string): Omit<Product, "title"> {
  const variants = "hasVariant" in product ? listOf(product["hasVariant"]) : [product];
  const all = variants.flatMap((variant) =>
    listOf(variant["offers"]).map((offer) => ({ offer, url: offer["url"] ?? variant["url"] })),
  );
  const wanted = variantIn(page.address, page) ?? variantIn(product["url"], page);
  const chosen = all.filter(({ url }) => wanted && variantIn(url, page) === wanted);
  const offers = (chosen.length > 0 ? chosen : all).map(({ offer }) => offer);
  // Those that are sold out often keep an old price. That only matters if nothing else is left.
  const available = offers.filter((offer) => !isSoldOut(offer));
  const prices = (available.length > 0 ? available : offers).map((offer) => priceIn(offer, today));
  const [price = null, ...others] = prices;
  const isClear = others.every(
    (other) => other?.amountMinor === price?.amountMinor && other?.currency === price?.currency,
  );
  return { price: isClear ? price : null, hasSeveralPrices: !isClear };
}

const isSoldOut = ({ availability }: Data) =>
  /(?:SoldOut|OutOfStock|Discontinued)$/.test(String(availability));

function priceIn(offer: Data, today: string): Price | null {
  if (offer["price"] !== undefined) return asPrice(offer);
  const current = listOf(offer["priceSpecification"]).filter((data) => isUsual(data, today));
  return current.length === 1 ? asPrice(current[0]!) : null;
}

/** Not what it used to cost, what it costs per kilogram, or what only members pay. */
function isUsual(data: Data, today: string): boolean {
  const { priceType, referenceQuantity, validForMemberTier, validFrom, validThrough } = data;
  if (priceType || referenceQuantity || validForMemberTier) return false;
  const day = (value: unknown, usual: string) => String(value ?? usual).slice(0, 10);
  return day(validFrom, today) <= today && today <= day(validThrough, today);
}

function asPrice({ price, priceCurrency }: Data): Price | null {
  const currency = CURRENCIES.find((known) => known === priceCurrency);
  const match = /^(\d{1,7})(?:\.(\d{1,2})0*)?$/.exec(String(price));
  if (!currency || !match) return null;
  const amountMinor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amountMinor > 0 ? { amountMinor, currency } : null;
}
