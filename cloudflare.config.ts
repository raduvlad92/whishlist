import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "wishlist",
    compatibilityDate: "2026-12-01",
    entrypoint: "worker/index.ts",
    assets: {
      runWorkerFirst: [
        "/api/*",
        // Only for Convex, which has the Worker fetch pictures for it.
        "/service/*",
        "/healthz",
        "/g/*",
        "/my-gifts",
        "/",
        "/lists",
        "/lists/*",
        "/private",
        "/private/*",
        "/account",
        "/account/*",
        "/save",
        "/sign-in",
        "/support",
        "/privacy",
        // Only for the Worker, which serves it at the addresses of links.
        "/guest",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
      CONVEX_URL: bindings.secret(),
      CONVEX_SITE_URL: bindings.secret(),
      SERVICE_KEY_ID: bindings.secret(),
      SERVICE_KEY_SECRET: bindings.secret(),
      // Everyone at a party may share one address, and each open page asks about six times a
      // minute. So the limit per address is generous, and the tight one is per browser.
      ADDRESS_LIMIT: bindings.rateLimit({ namespace: "1001", simple: { limit: 600, period: 60 } }),
      WRITE_LIMIT: bindings.rateLimit({ namespace: "1002", simple: { limit: 20, period: 60 } }),
      // A page asks for one picture per idea, so these don't count towards the limit above.
      PICTURE_LIMIT: bindings.rateLimit({
        namespace: "1003",
        simple: { limit: 3000, period: 60 },
      }),
      IMAGES: bindings.images(),
      // Translates ideas. There is none on a developer's machine, see scripts/translator.mjs.
      AI: bindings.ai(),
      // Private. The jurisdiction keeps the files in the EU, and can't be changed later.
      PICTURES: bindings.r2({ name: "wishlist-pictures", jurisdiction: "eu" }),
      // Copies of all data, which only somebody with the other half of BACKUP_KEY can read.
      BACKUPS: bindings.r2({ name: "wishlist-backups", jurisdiction: "eu" }),
      // The app's own files, also those of earlier versions.
      RELEASES: bindings.r2({ name: "wishlist-releases", jurisdiction: "eu" }),
    },
    // Deletes the files of pictures that nothing shows any more, and makes a backup once a day.
    triggers: [triggers.scheduled({ schedule: "37 */4 * * *" })],
  },
});
