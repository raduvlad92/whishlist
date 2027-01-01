import { amazonProduct } from "./amazon.ts";
import { CURRENCIES, type Price } from "./money.ts";
import { parseShopLink } from "./shopLink.ts";
import { hasBrandApart, isAmazon, type ProductPage, productPage } from "./shops.ts";

/**
 * Reads what a shop says about a product in the parts of its page that are meant for machines:
 * structured data, see https://schema.org/Product, and what it hands to apps that show a preview of
 * a link, see https://ogp.me. There is no guessing from the rest of the page: a price that we did
 * not find can be typed in, but a wrong one looks right.
 */
export type Product = {
  title: string;
  /** What it is, in the shop's own words. Null if the page does not say. */
  about: string | null;
  /** The lowest one, if there are several. */
  price: Price | null;
  /** It costs different amounts, such as in different sizes, and the link does not say which. */
  hasSeveralPrices: boolean;
  /** Addresses of its pictures, with the most important one first. */
  pictures: string[];
};

type Data = { [key: string]: unknown };

const MAX_TITLE = 120;
const MAX_ABOUT = 300;
const MAX_PICTURES = 10;

/** Null if the page does not say what it is about, or is about another product than the link is. */
export function readProduct(html: string, page: ProductPage, today: string): Product | null {
  const meta = metaIn(html);
  const products = isAmazon(page) ? listOf(amazonProduct(html, page)) : structuredData(html);
  const data = productIn(products, page, titleIn(meta)) ?? {};
  const all = offersOf(data);
  if (isAnotherVariant(data, all, page)) return null;
  const title = titleOf(data, hasBrandApart(page)) || titleIn(meta);
  if (!title) return null;

  const offers = chosen(all, data, page);
  const found = priceOf(offers, today);
  const isUnpriced = !found.price && !found.hasSeveralPrices;
  const about = aboutIn(data["description"]) ?? aboutIn(first(meta, "og:description"));
  const own = [...offers.map(({ variant }) => variant), data].flatMap(({ image }) =>
    picturesIn(image, page),
  );
  const pictures = own.length > 0 ? own : picturesIn(meta.get("og:image"), page);
  return {
    title,
    about: about === title ? null : about,
    ...(isUnpriced ? { ...found, price: priceIn(meta) } : found),
    pictures: [...new Set(pictures)].slice(0, MAX_PICTURES),
  };
}

/** What a page says that somebody has open in their browser, and which address it began with. */
export type OpenText = { text: string; loaded: string };

export type OpenProduct = {
  product: Product;
  /** The page may still describe another size or colour, so there is no price. */
  isOutdated: boolean;
};

/**
 * Like `readProduct`, for a page that may have changed since it was loaded. Once somebody picks a
 * size, many shops only change the address and what is visible. What they tell machines stays as it
 * was. So after such a change it only counts if it names the new address.
 */
export function readOpenProduct(
  { text, loaded }: OpenText,
  page: ProductPage,
  today: string,
): OpenProduct | null {
  const product = readProduct(text, page, today);
  if (!product) return null;
  const meta = metaIn(text);
  const data = productIn(structuredData(text), page, titleIn(meta)) ?? {};
  const offers = offersOf(data);
  const named = [data["url"], ...offers.map(({ url }) => url)].filter(Boolean);
  const places = (named.length > 0 ? named : (meta.get("og:url") ?? [])).map(
    (url) => urlAt(url, page.address)?.href ?? "",
  );
  const isHere = (address: string) => productPage(address)?.address === page.address;
  const wanted = choiceIn(page.address);
  const isOther = offers.length > 0 && offers.every(({ url }) => differ(wanted, choiceIn(url)));
  if (!isOther && [loaded, ...places].some(isHere)) return { product, isOutdated: false };
  // They went on to another product, and this is still the one before.
  if (![loaded, ...places].some((place) => isSamePlace(place, page))) return null;
  return { product: { ...product, price: null, hasSeveralPrices: false }, isOutdated: true };
}

function structuredData(html: string): Data[] {
  const scripts = html.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json\b[^>]*>(.*?)<\/script/gis,
  );
  return [...scripts].flatMap(([, json]) => {
    try {
      return listOf(JSON.parse(json!)).flatMap((data) => [
        data,
        ...listOf(data["@graph"]),
        ...listOf(data["mainEntity"]),
      ]);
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

/** What is between the quotes is put last, because a shop can write almost anything there. */
const META = /<meta\b(?:"[^"]{0,5000}"|'[^']{0,5000}'|[^'">])*>/gi;
const ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

type Meta = Map<string, string[]>;

function metaIn(html: string): Meta {
  const meta: Meta = new Map();
  for (const [tag] of html.matchAll(META)) {
    const attributes = new Map(
      [...tag.matchAll(ATTRIBUTE)].map(([, name, ...values]) => [
        name!.toLowerCase(),
        values.find((value) => value !== undefined) ?? "",
      ]),
    );
    const name = ["property", "name", "itemprop"]
      .map((key) => attributes.get(key)?.toLowerCase())
      .find(Boolean);
    const content = plain(attributes.get("content"));
    if (name && content) meta.set(name, [...(meta.get(name) ?? []), content]);
  }
  return meta;
}

const first = (meta: Meta, ...names: string[]) =>
  names.map((name) => meta.get(name)?.[0]).find(Boolean);

/** Shops like to add their own name, which says nothing about the product. */
function titleIn(meta: Meta): string {
  const title = first(meta, "og:title") ?? "";
  const shop = first(meta, "og:site_name") ?? "";
  const hasShop = shop && title.toLowerCase().endsWith(shop.toLowerCase());
  const rest = hasShop ? title.slice(0, -shop.length).replace(/[\s|–—·:-]+$/, "") : "";
  return shortened(rest || title, MAX_TITLE);
}

/** Null if there are several, and nothing says which of them the page is about. */
function productIn(all: Data[], page: ProductPage, title: string): Data | null {
  const groups = all.filter((data) => isA(data, "ProductGroup"));
  if (groups.length === 1) return groups[0]!;
  const products = all.filter((data) => isA(data, "Product", "ProductGroup"));
  const nameOf = ({ name }: Data) => plain(name);
  const narrower = [
    products,
    products.filter(({ url }) => isSamePlace(url, page)),
    products.filter((data) => nameOf(data) === title),
  ];
  // Some pages describe the same product twice.
  const same = narrower.find((some) => new Set(some.map(nameOf)).size === 1);
  if (!same) return null;
  return { ...Object.assign({}, ...same), offers: same.flatMap(({ offers }) => listOf(offers)) };
}

function isSamePlace(url: unknown, { address }: ProductPage): boolean {
  const place = (at: URL | null) => at?.pathname.replace(/\/$/, "");
  const there = urlAt(url, address);
  return there !== null && place(there) === place(new URL(address));
}

function urlAt(address: unknown, base: string): URL | null {
  try {
    return typeof address === "string" && address ? new URL(address, base) : null;
  } catch {
    return null;
  }
}

/** One way to buy it, and the variant that it is about. Often that is simply the product. */
type Offer = { offer: Data; url: unknown; variant: Data };

function offersOf(product: Data): Offer[] {
  const variants = "hasVariant" in product ? listOf(product["hasVariant"]) : [product];
  return variants.flatMap((variant) =>
    listOf(variant["offers"])
      .flatMap(each)
      .map((offer) => ({ offer, url: offer["url"] ?? variant["url"], variant })),
  );
}

/** A summary of several offers often has them in it. If not, it says where they start and end. */
function each(offer: Data): Data[] {
  const { offers, lowPrice, highPrice } = offer;
  const inside = listOf(offers);
  if (inside.length > 0) return inside;
  if (lowPrice === undefined) return [offer];
  return [lowPrice, highPrice ?? lowPrice].map((price) => ({ ...offer, price }));
}

/** What an address says about the variant, as in "?size=116". */
const choiceIn = (address: unknown) =>
  new URLSearchParams(typeof address === "string" ? address.split("#")[0]!.split("?")[1] : "");

const shared = (a: URLSearchParams, b: URLSearchParams) => [...a.keys()].filter((key) => b.has(key));
const differ = (a: URLSearchParams, b: URLSearchParams) =>
  shared(a, b).some((key) => a.get(key) !== b.get(key));
const agree = (a: URLSearchParams, b: URLSearchParams) => shared(a, b).length > 0 && !differ(a, b);

const offersFor = (offers: Offer[], choice: URLSearchParams) =>
  offers.filter(({ url }) => agree(choiceIn(url), choice));

/** A shop that no longer has a variant shows another one instead. */
function isAnotherVariant({ url }: Data, offers: Offer[], { address }: ProductPage): boolean {
  const wanted = choiceIn(address);
  return differ(wanted, choiceIn(url)) && offersFor(offers, wanted).length === 0;
}

/** Those for the variant in the link, or else for the one that the page shows first, or else all. */
function chosen(offers: Offer[], { url }: Data, { address }: ProductPage): Offer[] {
  const [some = offers] = [address, url]
    .map((place) => offersFor(offers, choiceIn(place)))
    .filter((found) => found.length > 0);
  return some;
}

function titleOf({ name, brand }: Data, hasBrandApart: boolean): string {
  const title = plain(name);
  const maker = hasBrandApart ? plain(listOf(brand)[0]?.["name"] ?? brand) : "";
  const isNamed = title.toLowerCase().startsWith(maker.toLowerCase());
  return shortened(title && !isNamed ? `${maker} ${title}` : title, MAX_TITLE);
}

function shortened(text: string, most: number): string {
  if (text.length <= most) return text;
  const start = text.slice(0, most + 1);
  const end = start.lastIndexOf(" ");
  return start.slice(0, end > most / 2 ? end : most).replace(/[\s,;:|–—-]+$/, "");
}

/** The first sentences, as many as fit. */
function aboutIn(text: unknown): string | null {
  const all = plain(plain(text).replace(/<\/?[a-z][^<>]*>/gi, " "));
  // Some shops cut it off themselves, in the middle of a sentence.
  const whole = all.replace(/\s*(?:…|\.{3})$/, "");
  if (whole === all && all.length <= MAX_ABOUT) return all || null;
  const ends = [...whole.matchAll(/[.!?](?=\s|$)/g)].map(({ index }) => index + 1);
  const end = ends.findLast((end) => end <= MAX_ABOUT) ?? 0;
  if (end > MAX_ABOUT / 5) return whole.slice(0, end);
  return `${shortened(whole, MAX_ABOUT - 1)}…`;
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

function picturesIn(images: unknown, { address }: ProductPage): string[] {
  return [images].flat().flatMap((image) => {
    const source = typeof image === "object" && image ? (image as Data) : { url: image };
    const url = urlAt(plain(source["contentUrl"] ?? source["url"]), address);
    if (!url) return [];
    // Old pages may still say "http", although the same file is there either way.
    if (url.protocol === "http:") url.protocol = "https:";
    return parseShopLink(url.href) ?? [];
  });
}

function priceOf(all: Offer[], today: string): Pick<Product, "price" | "hasSeveralPrices"> {
  const offers = all.map(({ offer }) => offer);
  // Those that are sold out often keep an old price. That only matters if nothing else is left.
  const available = offers.filter((offer) => !isSoldOut(offer));
  const prices = (available.length > 0 ? available : offers)
    .map((offer) => currentPrice(offer, today))
    .filter((price) => price !== null)
    .sort((a, b) => a.amountMinor - b.amountMinor);
  const [lowest = null] = prices;
  // Nothing says which of them is for whom.
  const isMixed = prices.some(({ currency }) => currency !== lowest!.currency);
  return {
    price: isMixed ? null : lowest,
    hasSeveralPrices: isMixed || prices.at(-1)?.amountMinor !== lowest?.amountMinor,
  };
}

const isSoldOut = ({ availability }: Data) =>
  /(?:SoldOut|OutOfStock|Discontinued)$/.test(String(availability));

function currentPrice(offer: Data, today: string): Price | null {
  if (offer["price"] !== undefined) return asPrice(offer["price"], offer["priceCurrency"]);
  const current = listOf(offer["priceSpecification"]).filter((data) => isUsual(data, today));
  return current.length === 1
    ? asPrice(current[0]!["price"], current[0]!["priceCurrency"] ?? offer["priceCurrency"])
    : null;
}

/** Not what it used to cost, what it costs per kilogram, or what only members pay. */
function isUsual(data: Data, today: string): boolean {
  const { priceType, referenceQuantity, validForMemberTier, validFrom, validThrough } = data;
  if (priceType || referenceQuantity || validForMemberTier) return false;
  const day = (value: unknown, usual: string) => String(value ?? usual).slice(0, 10);
  return day(validFrom, today) <= today && today <= day(validThrough, today);
}

/** From what a page says for previews. The last one also stands beside other products. */
function priceIn(meta: Meta): Price | null {
  const amount = first(meta, "product:sale_price:amount", "product:price:amount", "og:price:amount");
  const currency = first(meta, "product:price:currency", "og:price:currency", "pricecurrency");
  const beside = new Set(meta.get("price"));
  return asPrice(amount ?? (beside.size === 1 ? [...beside][0] : undefined), currency);
}

/** "1299.00", and also "1,299.00" or "1.299,00". Without its cents, "1.299" could be either. */
const AMOUNT = /^(\d{1,7}|\d{1,3}(?:,\d{3})+(?=\.)|\d{1,3}(?:\.\d{3})+(?=,))(?:[.,](\d{1,2})0*)?$/;

function asPrice(amount: unknown, unit: unknown): Price | null {
  const currency = CURRENCIES.find((known) => known === unit);
  const match = AMOUNT.exec(String(amount).trim());
  if (!currency || !match) return null;
  const whole = Number(match[1]!.replace(/[.,]/g, ""));
  const amountMinor = whole * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amountMinor > 0 ? { amountMinor, currency } : null;
}
