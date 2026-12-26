type Sources = Record<string, string[]>;

/** Of web/start.js, which is part of every page and not a file of its own. */
const START_HASH = "sha256-xvtH0uzAlCIO30gf4w+49/mOZooVMaPDYqDCwE0Iupc=";
/** Of web/guest/early.js, which is part of the guest page. */
const EARLY_HASH = "sha256-oFlWUHZRKV2xHBpOwaBu1eC6XmMIeWtJJ1q3bcmHr7U=";

const base: Sources = {
  "default-src": ["'none'"],
  "script-src": ["'self'", `'${START_HASH}'`],
  "style-src": ["'self'"],
  "font-src": ["'self'"],
  "img-src": ["'self'"],
  "connect-src": ["'self'"],
  "base-uri": ["'none'"],
  "form-action": ["'none'"],
  "frame-ancestors": ["'none'"],
};

/**
 * What Clerk's sign-in form needs, from https://clerk.com/docs/guides/secure/best-practices/csp-headers.
 * It adds its styles while running, which only 'unsafe-inline' allows.
 */
const clerkSources = (origin: string): Sources => ({
  "script-src": [origin, "https://challenges.cloudflare.com", "https://*.protect.clerk.com"],
  "style-src": ["'unsafe-inline'"],
  "img-src": ["https://img.clerk.com", "data:"],
  "connect-src": [origin, "https://*.protect.clerk.com:*"],
  "worker-src": ["'self'", "blob:"],
  "frame-src": ["https://challenges.cloudflare.com", "https://*.protect.clerk.com"],
});

function policy(...extras: Sources[]) {
  const sources = { ...base };
  for (const extra of extras) {
    for (const [directive, added] of Object.entries(extra)) {
      sources[directive] = [...(sources[directive] ?? []), ...added];
    }
  }
  return Object.entries(sources)
    .map(([directive, allowed]) => `${directive} ${allowed.join(" ")}`)
    .join("; ");
}

/** The page about privacy only shows text. */
export const privacyPolicy = policy();

/** Guests load nothing from anyone else. */
export const guestPolicy = policy({ "script-src": [`'${EARLY_HASH}'`] });

/**
 * The organiser app talks to Convex over a WebSocket, so it needs both kinds of address. It
 * fetches pictures itself, with the sign-in, and shows them from its own memory.
 */
export function ownerPolicy(convexUrl: string, clerkKey: string | undefined) {
  const own = {
    "connect-src": [convexUrl, convexUrl.replace(/^http/, "ws")],
    "img-src": ["blob:"],
  };
  return clerkKey ? policy(own, clerkSources(clerkOrigin(clerkKey))) : policy(own);
}

/** A publishable key is a prefix followed by Clerk's address for the application, in base64. */
function clerkOrigin(publishableKey: string) {
  const host = atob(publishableKey.replace(/^pk_(test|live)_/, "")).replace(/\$$/, "");
  return new URL(`https://${host}`).origin;
}
