import { type Product, readProduct } from "../../shared/productPage.ts";
import { type ProductPage, productPage, SHOP_IDS, type ShopId } from "../../shared/shops.ts";
import { env } from "../_generated/server";
import { isPaused } from "./pauses.ts";

/** The only file that asks shops for anything. */

const TIMEOUT_MS = 8_000;
const MOST_REDIRECTS = 3;
/** Most pages need less than two. What we look for is somewhere in between. */
const MOST_BYTES = 3 * 1024 * 1024;

/** None, until somebody has decided about each of them. See docs/shops.md. */
export function shopsOn(): ShopId[] {
  if (isPaused("everything")) return [];
  const words = (env.SHOPS ?? "").split(/[\s,]+/);
  return SHOP_IDS.filter((shop) => words.includes(shop));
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

const failure = (problem: string, canPass = false): Reading => ({
  product: null,
  problem,
  canPass,
});

/** Looks at one page, the way it is sent to anyone. Nothing in it is ever run or kept. */
export async function readPage(page: ProductPage): Promise<Reading> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let { address } = page;
  try {
    for (let redirects = 0; redirects <= MOST_REDIRECTS; redirects++) {
      const response = await fetch(placeOf({ ...page, address }), {
        // Followed by hand, because they could lead anywhere.
        redirect: "manual",
        headers: { Accept: "text/html", "User-Agent": "LinkPreview/1.0" },
        signal,
      });
      const { status, headers } = response;
      const target = status >= 300 && status < 400 && headers.get("Location");
      if (!target) {
        if (!response.ok) return failure(`http_${status}`, status >= 500);
        const today = new Date().toISOString().slice(0, 10);
        const product = readProduct(await textOf(response), page, today);
        return product ? { product, problem: null, canPass: false } : failure("unclear");
      }
      await response.body?.cancel();
      const next = productPage(new URL(target, address).href);
      if (next?.shop !== page.shop) return failure("elsewhere");
      ({ address } = next);
    }
    return failure("elsewhere");
  } catch {
    return failure("no_answer", true);
  }
}

/** Machines of our own have a small shop instead. See scripts/shops.mjs. */
function placeOf({ shop, address }: ProductPage): string {
  if (!env.SHOP_PROXY) return address;
  const { pathname, search } = new URL(address);
  return `${env.SHOP_PROXY}/${shop}${pathname}${search}`;
}

async function textOf(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (reader && bytes < MOST_BYTES) {
    const { done, value } = await reader.read();
    if (done) return text;
    bytes += value.length;
    text += decoder.decode(value, { stream: true });
  }
  await reader?.cancel();
  return text;
}
