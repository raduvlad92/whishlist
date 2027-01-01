import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({
  env: {
    APP_ENV: v.union(v.literal("local"), v.literal("test"), v.literal("production")),
    /** JSON object of key ID to secret, shared with the Worker. */
    SERVICE_KEYS: v.string(),
    /** JSON array of { id, secret }. See shared/linkCopy.ts. */
    LINK_KEYS: v.string(),
    CLERK_JWT_ISSUER_DOMAIN: v.optional(v.string()),
    /** JSON array of the user IDs of those who may use the support page. */
    SUPPORT_OPERATORS: v.optional(v.string()),
    /** What is switched off for a while, such as "links accounts". See shared/pauses.ts. */
    PAUSED: v.optional(v.string()),
    /** Without these two and APP_URL, no emails are sent, and guests are never offered any. */
    RESEND_KEY: v.optional(v.string()),
    /** Such as "Wishlist <gifts@example.com>". */
    MAIL_FROM: v.optional(v.string()),
    /**
     * Where the app is, for links in emails, and for asking the Worker to fetch pictures. Without a
     * slash at the end.
     */
    APP_URL: v.optional(v.string()),
    /** Only on machines of our own, which have a mailbox instead. See scripts/mailbox.mjs. */
    RESEND_URL: v.optional(v.string()),
    /** Whose pages we don't look at, such as "ikea.com tchibo.de". See docs/shops.md. */
    SHOPS_OFF: v.optional(v.string()),
    /** Only on machines of our own, which have small shops instead. See scripts/shops.mjs. */
    SHOP_PROXY: v.optional(v.string()),
    /** The public half of the key for backups, as a JSON Web Key. There are none without it. */
    BACKUP_KEY: v.optional(v.string()),
    /** Public keys of the test sign-in issuer. Ignored in production. */
    TEST_AUTH_JWKS: v.optional(v.string()),
  },
});
