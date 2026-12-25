import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { sha256 } from "../shared/crypto.ts";

/**
 * The guest's only credential. The browser holds the token and Convex holds its digest.
 *
 * The `__Host-` prefix makes browsers refuse the cookie unless it is secure and tied to this exact
 * host. Other sites under the same parent domain can neither read it nor plant their own.
 */
const isLocal = (c: Context) => new URL(c.req.url).protocol === "http:";
const cookieName = (c: Context) => (isLocal(c) ? "guest" : "__Host-guest");

export async function sessionDigest(c: Context): Promise<string | null> {
  const token = getCookie(c, cookieName(c));
  return token ? sha256(token) : null;
}

export function storeSession(c: Context, token: string, expiresAt: number): void {
  setCookie(c, cookieName(c), token, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: !isLocal(c),
    maxAge: Math.floor((expiresAt - Date.now()) / 1000),
  });
}

/** Moves the expiry of the cookie the browser already has. */
export function extendSession(c: Context, expiresAt: number): void {
  const token = getCookie(c, cookieName(c));
  if (token) storeSession(c, token, expiresAt);
}
