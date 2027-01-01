import { type Product, readProduct } from "../../shared/productPage.ts";
import { mayRead, USER_AGENT } from "../../shared/robots.ts";
import { parseShopLink } from "../../shared/shopLink.ts";
import { type ProductPage, productPage } from "../../shared/shops.ts";
import { env } from "../_generated/server";
import { isPaused } from "./pauses.ts";

/**
 * The only file that asks shops for pages. Organisers decide where that leads, so it must never be
 * anywhere that only we can reach: every address is a public name with "https" in front, also after
 * a redirect. A name that leads to a private address has no certificate for it, so the connection
 * ends before we have asked for anything.
 */

/** For everything together, so that there is time left for a picture. See `LEASE` in lookups. */
const TIMEOUT_MS = 10_000;
const MOST_REDIRECTS = 3;
/** Most pages need less than two. What we look for is somewhere in between. */
const MOST_BYTES = 3 * 1024 * 1024;
/** As much as the standard asks for. */
const MOST_ROBOTS_BYTES = 500 * 1024;

export const looksAtShops = () => !isPaused("everything") && !isPaused("shops");

/** Any shop, unless somebody has switched it off. See docs/shops.md. */
export function isShopOn(shop: string): boolean {
  const off = (env.SHOPS_OFF ?? "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  return looksAtShops() && !off.some((host) => shop === host || shop.endsWith(`.${host}`));
}

export type Reading = {
  product: Product | null;
  /** Why there is none. The kind of problem, and never anything about the page. */
  problem: string | null;
  /** Trying again in a moment could help. */
  canPass: boolean;
};

/** What a shop answers that does not want us, or not that often. */
export const REFUSALS = ["http_401", "http_403", "http_429"];

class Problem extends Error {
  readonly kind: string;
  readonly canPass: boolean;
  constructor(kind: string, canPass = false) {
    super(kind);
    this.kind = kind;
    this.canPass = canPass;
  }
}

/** Looks at one page, the way it is sent to anyone. Nothing in it is ever run or kept. */
export async function readPage(page: ProductPage): Promise<Reading> {
  try {
    const product = await productOn(page, AbortSignal.timeout(TIMEOUT_MS));
    return { product, problem: null, canPass: false };
  } catch (error) {
    const { kind, canPass } = error instanceof Problem ? error : new Problem("no_answer", true);
    return { product: null, problem: kind, canPass };
  }
}

async function productOn({ address }: ProductPage, signal: AbortSignal): Promise<Product> {
  /** By origin, because a redirect can lead to another shop, which has rules of its own. */
  const known = new Map<string, string>();
  const pages: ProductPage[] = [];
  const response = await ask(address, "text/html", signal, async (link) => {
    const page = productPage(link);
    if (!page || !isShopOn(page.shop)) throw new Problem("elsewhere");
    const { origin } = new URL(page.address);
    const robots = known.get(origin) ?? (await robotsOf(origin, signal));
    known.set(origin, robots);
    if (!mayRead(robots, page.address)) throw new Problem("not_allowed");
    pages.push(page);
    return page.address;
  });
  if (!response.ok) throw problemOf(response);
  const today = new Date().toISOString().slice(0, 10);
  const product = readProduct(await textOf(response, MOST_BYTES), pages.at(-1)!, today);
  if (!product) throw new Problem("unclear");
  return product;
}

/** What a shop wants nobody to read. Empty if it does not say. */
async function robotsOf(origin: string, signal: AbortSignal): Promise<string> {
  const response = await ask(`${origin}/robots.txt`, "text/plain", signal, async (link) => {
    const address = parseShopLink(link);
    if (!address) throw new Problem("elsewhere");
    return address;
  });
  if (response.ok) return textOf(response, MOST_ROBOTS_BYTES);
  const problem = problemOf(response);
  // A shop that turns us away even here does not want us at all.
  if (problem.canPass || REFUSALS.includes(problem.kind)) throw problem;
  return "";
}

const problemOf = ({ status }: Response) => new Problem(`http_${status}`, status >= 500);

/** Follows redirects by hand, because they could lead anywhere. `check` says what to ask for. */
async function ask(
  start: string,
  accept: string,
  signal: AbortSignal,
  check: (link: string) => Promise<string>,
): Promise<Response> {
  let link = start;
  for (let redirects = 0; redirects <= MOST_REDIRECTS; redirects++) {
    const address = await check(link);
    const response = await fetch(placeOf(address), {
      redirect: "manual",
      headers: { Accept: accept, "User-Agent": USER_AGENT },
      signal,
    });
    const { status, headers } = response;
    const target = status >= 300 && status < 400 && headers.get("Location");
    if (!target) return response;
    await response.body?.cancel();
    link = new URL(target, address).href;
  }
  throw new Problem("elsewhere");
}

/** Machines of our own have small shops instead. See scripts/shops.mjs. */
export function placeOf(address: string): string {
  if (!env.SHOP_PROXY) return address;
  const { hostname, pathname, search } = new URL(address);
  return `${env.SHOP_PROXY}/${hostname}${pathname}${search}`;
}

async function textOf(response: Response, most: number): Promise<string> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (reader && bytes < most) {
    const { done, value } = await reader.read();
    if (done) return text;
    bytes += value.length;
    text += decoder.decode(value, { stream: true });
  }
  await reader?.cancel();
  return text;
}
