import { amazonPath } from "./amazon.ts";
import { parseShopLink, shopHost } from "./shopLink.ts";

/**
 * Which pages we look at for an organiser who added a link. Any shop will do, unless its terms
 * forbid it. What a shop says in its robots.txt is checked before every visit, see
 * convex/lib/shopPages.ts.
 */

/** Shops that need a rule of their own. All others are read the same way. */
type Rule = {
  /** The only parameters that we ask for, because the shop's robots.txt forbids others. */
  parameters: string[];
  /** Names on the page leave the brand out and show it above. */
  hasBrandApart?: true;
  /** The path to ask for. Null if it does not lead to a product. */
  path?: (path: string) => string | null;
};

const zalando: Rule = { parameters: ["size"], hasBrandApart: true };

/** By host, without "www.". */
const RULES: Record<string, Rule> = {
  "hugendubel.de": { parameters: [] },
  "ikea.com": { parameters: [] },
  // It turns us away, so its pages only come from the browser of an organiser.
  "otto.de": { parameters: ["variationId"], hasBrandApart: true },
  "tchibo.de": { parameters: ["article_id"] },
  "zalando.de": zalando,
  "zalando.it": zalando,
};

/** One for each country, all made alike. */
const AMAZON = /^(?:.+\.)?amazon\.(?:com?\.)?[a-z]+$/;
const amazon: Rule = { parameters: [], path: amazonPath };

/** Their terms forbid it, see docs/shops.md. Links to them work, and we never open one. */
const LEFT_ALONE = [
  /^(?:[^/]+\.)?(?:ebay|playmobil|ravensburger)\.(?:com?\.)?[a-z]+\//,
  /^(?:ebay\.us|libris\.ro|ikea\.com\/ro)\//,
];

/** What to ask for, and whom. The shop is its host, without "www.". */
export type ProductPage = { shop: string; address: string };

/**
 * The page behind a link. Null if we don't look at it: because we leave the shop alone, or because
 * it is a shop's first page, which is not about anything. Its own results always pass unchanged.
 */
export function productPage(link: string): ProductPage | null {
  const checked = parseShopLink(link);
  if (!checked) return null;
  const { origin, pathname, searchParams, search } = new URL(checked);
  const shop = shopHost(checked);
  if (LEFT_ALONE.some((place) => place.test(shop + pathname))) return null;
  if (pathname === "/" && !search) return null;
  const rule = ruleFor(shop);
  if (!rule) return { shop, address: `${origin}${pathname}${search}` };
  const kept = rule.parameters.flatMap((name) => {
    const value = searchParams.get(name);
    return value ? [`${name}=${encodeURIComponent(value)}`] : [];
  });
  const path = rule.path ? rule.path(pathname) : pathname;
  if (path === null) return null;
  const query = kept.length > 0 ? `?${kept.join("&")}` : "";
  return { shop, address: `${origin}${path}${query}` };
}

const ruleFor = (shop: string): Rule | undefined =>
  AMAZON.test(shop) ? amazon : Object.hasOwn(RULES, shop) ? RULES[shop] : undefined;

export const isAmazon = ({ shop }: ProductPage) => AMAZON.test(shop);

export const hasBrandApart = ({ shop }: ProductPage) => ruleFor(shop)?.hasBrandApart === true;
