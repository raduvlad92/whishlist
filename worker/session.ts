import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { randomSecret, sha256 } from "../shared/crypto.ts";

/**
 * Browsers hold random tokens and Convex holds their digests. `guest` is a guest's only
 * credential. `owner` marks a browser in which an organiser is signed in, and grants nothing.
 *
 * The `__Host-` prefix makes browsers refuse the cookie unless it is secure and tied to this exact
 * host. Other sites under the same parent domain can neither read it nor plant their own.
 */
type Holder = "guest" | "owner";

const OWNER_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

const isLocal = (c: Context) => new URL(c.req.url).protocol === "http:";
const cookieName = (c: Context, holder: Holder) => (isLocal(c) ? holder : `__Host-${holder}`);

async function digestOf(c: Context, holder: Holder): Promise<string | null> {
  const token = getCookie(c, cookieName(c, holder));
  return token ? sha256(token) : null;
}
export const sessionDigest = (c: Context) => digestOf(c, "guest");
export const ownerDigest = (c: Context) => digestOf(c, "owner");

function store(c: Context, holder: Holder, token: string, expiresAt: number): void {
  setCookie(c, cookieName(c, holder), token, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: !isLocal(c),
    maxAge: Math.floor((expiresAt - Date.now()) / 1000),
  });
}

export function storeSession(c: Context, token: string, expiresAt: number): void {
  store(c, "guest", token, expiresAt);
}

/** Moves the expiry of the cookie the browser already has. */
export function extendSession(c: Context, expiresAt: number): void {
  const token = getCookie(c, cookieName(c, "guest"));
  if (token) storeSession(c, token, expiresAt);
}

/** Starts or extends the time during which this browser counts as an organiser's. */
export function markOwner(c: Context): Promise<string> {
  const token = getCookie(c, cookieName(c, "owner")) ?? randomSecret();
  store(c, "owner", token, Date.now() + OWNER_LIFETIME_MS);
  return sha256(token);
}

export function forgetOwner(c: Context): void {
  deleteCookie(c, cookieName(c, "owner"), { path: "/", secure: !isLocal(c) });
}
