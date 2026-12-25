/** Longer addresses are search results or tracking, and some shops refuse them anyway. */
const MAX_LENGTH = 2_048;

/**
 * Parameters that only tell a shop where a visitor came from. Everything else stays, because it may
 * select a colour or a size.
 */
const TRACKING = new RegExp(
  `^(?:${[
    "utm_.*",
    "(?:g|dc|fb|ms|tt|tw|y)clid",
    "gclsrc",
    "[gw]braid",
    "gad_.*",
    "_g[al]",
    "srsltid",
    "igshid",
    "igsh",
    "epik",
    "mc_[ce]id",
    "mkt_tok",
    "_hsenc",
    "_hsmi",
    // Amazon
    "p[df]_rd_.*",
    "ref_",
    "ascsubtag",
  ].join("|")})$`,
  "i",
);

/** A public name with a normal ending. IP addresses and single words such as "localhost" are not. */
const PUBLIC_HOST = /^(?:[a-z0-9_-]+\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/;
const PRIVATE_ENDING =
  /\.(?:local|localhost|localdomain|internal|intranet|lan|home|corp|private|test|invalid|onion|arpa)$/;

/**
 * Checks a link to a shop and removes tracking from it. Returns null for anything that guests
 * should not be sent to. Its own results always pass unchanged.
 */
export function parseShopLink(text: string): string | null {
  const trimmed = text.trim();
  // Browsers would hide a space inside, so two links pasted together would look like one.
  if (/\s/.test(trimmed)) return null;
  const url = read(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (url?.protocol !== "https:" || url.port || url.username || url.password) return null;
  if (!PUBLIC_HOST.test(url.hostname) || PRIVATE_ENDING.test(url.hostname)) return null;

  // Not through `searchParams`, which rewrites everything that stays and can break it.
  const kept = url.search.slice(1).split("&").filter((part) => !TRACKING.test(part.split("=")[0]!));
  const query = kept.join("&");
  const link = `${url.origin}${url.pathname}${query && `?${query}`}${url.hash}`;
  return link.length <= MAX_LENGTH ? link : null;
}

function read(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

/** Where a link leads, as people recognise it. */
export const shopHost = (url: string) => new URL(url).hostname.replace(/^www\./, "");
