import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "wishlist",
    compatibilityDate: "2026-12-01",
    entrypoint: "worker/index.ts",
    assets: { runWorkerFirst: ["/api/*", "/g/*", "/healthz"] },
    env: {
      ASSETS: bindings.assets(),
      CONVEX_SITE_URL: bindings.secret(),
      SERVICE_KEY_ID: bindings.secret(),
      SERVICE_KEY_SECRET: bindings.secret(),
    },
  },
});
