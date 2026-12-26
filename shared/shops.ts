import { parseShopLink, shopHost } from "./shopLink.ts";

/**
 * Shops whose product pages we know how to read. Each country counts as a shop of its own. Being
 * here does not mean that a shop is switched on, see docs/shops.md.
 */
type Shop = {
  /** How we call it when we say which shops we know. */
  name: string;
  /** Without "www.". */
  host: string;
  /** Pages about one product. Nothing else is ever requested. */
  product: RegExp;
  /** Parameters that select a variant. All others are left out, because robots.txt may forbid them. */
  variant?: string;
  /** Names on the page leave the brand out and show it above. */
  hasBrandApart?: true;
};

const zalando = {
  product: /^\/[a-z0-9-]+-[a-z0-9]{9}-[a-z0-9]{3}\.html$/,
  variant: "size",
  hasBrandApart: true,
} as const;

export const SHOPS = {
  hugendubel: {
    name: "hugendubel.de",
    host: "hugendubel.de",
    product: /^\/de\/[\w-]+\/[^/]+-\d+-produkt-details\.html$/,
  },
  ikea_de: {
    name: "ikea.com/de",
    host: "ikea.com",
    product: /^\/de\/de\/p\/[^/]+-s?\d{8}\/?$/,
  },
  tchibo: {
    name: "tchibo.de",
    host: "tchibo.de",
    product: /^\/products\/\d+(?:\/[^/]+)?\/?$/,
    variant: "article_id",
  },
  zalando_de: { name: "zalando.de", host: "zalando.de", ...zalando },
  zalando_it: { name: "zalando.it", host: "zalando.it", ...zalando },
} as const satisfies Record<string, Shop>;

export type ShopId = keyof typeof SHOPS;
export const SHOP_IDS = Object.keys(SHOPS) as ShopId[];

/** What to request for a link: always a product page of a shop that we know. */
export type ProductPage = { shop: ShopId; address: string };

/** Null if the link leads anywhere else. Its own results always pass unchanged. */
export function productPage(link: string): ProductPage | null {
  const checked = parseShopLink(link);
  if (!checked) return null;
  const { pathname, searchParams } = new URL(checked);
  const shop = SHOP_IDS.find((id) => {
    const { host, product }: Shop = SHOPS[id];
    return shopHost(checked) === host && product.test(pathname);
  });
  if (!shop) return null;
  const { host, variant }: Shop = SHOPS[shop];
  const selected = variant && searchParams.get(variant);
  const query = selected ? `?${variant}=${encodeURIComponent(selected)}` : "";
  return { shop, address: `https://www.${host}${pathname}${query}` };
}
