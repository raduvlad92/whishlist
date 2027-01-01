import type { ProductPage } from "./shops.ts";

/**
 * Amazon says nothing about a product in the parts of its pages that are meant for machines, so this
 * reads the few places where its own forms and scripts keep it. They were the same on every page
 * that we looked at, see docs/shops.md. What is unclear there is left out, like anywhere else.
 */

/** What its sites charge in. To visitors from abroad, some show an amount converted for them. */
const CURRENCY: Record<string, string> = {
  "amazon.de": "EUR",
  "amazon.it": "EUR",
  "amazon.fr": "EUR",
  "amazon.es": "EUR",
  "amazon.nl": "EUR",
  "amazon.ie": "EUR",
  "amazon.com.be": "EUR",
  "amazon.co.uk": "GBP",
  "amazon.com": "USD",
};

const NUMBER = "[A-Z0-9]{10}";
const PRODUCT = new RegExp(
  `^(/-/[a-z]{2}(?:_[A-Z]{2})?)?/(?:.+/)?(?:dp|gp/product|gp/aw/d)/(${NUMBER})(?:/|$)`,
);

/**
 * The shortest path to the product that a link is about, in the language of the link. The rest says
 * what somebody searched for. Null if it is not about a product.
 */
export function amazonPath(path: string): string | null {
  const [, language = "", number] = PRODUCT.exec(path) ?? [];
  return number ? `${language}/dp/${number}` : null;
}

/** The product on a page, in the words of https://schema.org/Product. Null if it is another one. */
export function amazonProduct(html: string, { shop, address }: ProductPage) {
  const wanted = address.slice(-10);
  const shown = fieldIn(html, 'id="ASIN"');
  // A number can stand for all sizes and colours together. Then the page shows one of them.
  const family = new RegExp(`"parentAsin"\\s*:\\s*"(${NUMBER})"`).exec(html)?.[1];
  if (!shown || (shown !== wanted && family !== wanted)) return null;
  return {
    "@type": "Product",
    name: between(html, '<span id="productTitle"', "</span>"),
    description: aboutIn(html),
    image: picturesIn(html),
    offers: offerIn(html, CURRENCY[shop]),
  };
}

/** What goes into the basket, if that is also what the page shows. Used copies come after it. */
function offerIn(html: string, usual: string | undefined) {
  const inBasket = (what: string) =>
    fieldIn(html, `name="items[0.base][customerVisiblePrice][${what}]"`);
  const price = inBasket("amount");
  const priceCurrency = inBasket("currencyCode");
  const shown = fieldIn(html, 'id="twister-plus-price-data-price"');
  const isClear = price && shown && Number(price) === Number(shown) && priceCurrency === usual;
  return isClear ? { "@type": "Offer", price, priceCurrency } : undefined;
}

function picturesIn(html: string): string[] {
  const all = between(html, "'colorImages'", "\n") ?? "";
  const pictures = all.matchAll(/"hiRes":(?:"([^"]+)"|null),.*?"large":"([^"]+)"/g);
  return [...pictures].map(([, best, large]) => best ?? large!);
}

/** The points beside the picture, or what a book is about. */
function aboutIn(html: string): string | undefined {
  const list =
    listAfter(html, '<div id="feature-bullets"') ?? listAfter(html, 'class="product-facts-title"');
  if (!list) {
    const book = '<div id="bookDescription_feature_div"';
    return between(html, book, '<div class="a-expander-header');
  }
  return [...list.matchAll(/<li\b[^>]*>(.*?)<\/li>/gs)]
    .map(([, point]) => point!.replace(/<[^>]*>/g, " ").trim())
    .filter(Boolean)
    .map((point) => (/[.!?…]$/.test(point) ? point : `${point}.`))
    .join(" ");
}

/** Further away, a list belongs to something else. */
const NEAR = 1_500;

function listAfter(html: string, start: string): string | undefined {
  const at = html.indexOf(start);
  const list = at === -1 ? -1 : html.indexOf("<ul", at);
  return list === -1 || list - at > NEAR ? undefined : between(html.slice(list), "<ul", "</ul>");
}

/** What is inside the first tag that starts like this. Searching is quick, even in a long page. */
function between(html: string, start: string, end: string): string | undefined {
  const at = html.indexOf(start);
  if (at === -1) return undefined;
  const inside = start.startsWith("<") ? html.indexOf(">", at) + 1 : at;
  const until = html.indexOf(end, inside);
  return until === -1 ? undefined : html.slice(inside, until);
}

/** The value of the first field with this attribute. */
function fieldIn(html: string, attribute: string): string | undefined {
  const at = html.indexOf(attribute);
  if (at === -1) return undefined;
  const tag = html.slice(html.lastIndexOf("<", at), html.indexOf(">", at));
  return /\bvalue="([^"]*)"/.exec(tag)?.[1];
}
