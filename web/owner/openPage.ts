import type { OpenText } from "../../shared/productPage.ts";
import { parseShopLink } from "../../shared/shopLink.ts";

/**
 * A page of a shop that somebody had open when they pressed our button there. Its text is only what
 * is meant for machines.
 */
export type OpenPage = OpenText & { link: string };

/** Once encoded. Firefox allows addresses of a million letters, and other browsers more. */
const MOST = 900_000;

/**
 * What the browser keeps as a bookmark and runs on the page of a shop. It only takes what the page
 * says to search engines and for previews, and leaves the rest to us, because nobody ever updates a
 * bookmark. All of it goes behind the "#", so it never appears in an address that a server sees.
 */
export function shopButton(app: string): string {
  const script = `(() => {
    let text = "";
    let size = 0;
    const scripts = 'script[type="application/ld+json"]';
    const meta = 'meta[property],meta[itemprop],meta[name^="og:"]';
    for (const part of document.querySelectorAll(scripts + "," + meta)) {
      const html = part.outerHTML;
      if (part.tagName === "SCRIPT" && !html.includes("Product")) continue;
      size += encodeURIComponent(html).length;
      if (size > ${MOST}) break;
      text += html;
    }
    const loaded = performance.getEntriesByType("navigation")[0]?.name ?? "";
    const page = new URLSearchParams({ link: location.href, loaded, text });
    const address = ${JSON.stringify(app)} + "/save#" + page;
    const tab = open(address);
    if (tab) tab.opener = null;
    else location.href = address;
  })()`;
  return `javascript:${encodeURIComponent(script.replace(/\n\s*/g, " "))}`;
}

/** It has to last while somebody signs in, which can lead to other pages and back. */
const KEY = "open-page";
let latest: OpenPage | null = null;

/** Takes a page out of the address. Any website can send people there, so nothing else happens. */
export function keepOpenPage(hash: string): void {
  const brought = new URLSearchParams(hash.slice(1));
  const part = (name: string) => brought.get(name) ?? "";
  const link = parseShopLink(part("link"));
  latest = link ? { link, loaded: part("loaded"), text: part("text") } : null;
  try {
    if (latest) sessionStorage.setItem(KEY, JSON.stringify(latest));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage is blocked or full. It is still here until the page is loaded again.
  }
}

export function readOpenPage(): OpenPage | null {
  try {
    return latest ?? (JSON.parse(sessionStorage.getItem(KEY) ?? "null") as OpenPage | null);
  } catch {
    return null;
  }
}

export function forgetOpenPage(): void {
  latest = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
