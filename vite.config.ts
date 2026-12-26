import { readFileSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { localSignIn } from "./scripts/localSignIn.ts";

/** Fails the build if the guest page could load sign-in code or talk to Convex directly. */
function guestBundleGuard(): Plugin {
  const forbidden = /node_modules\/(@clerk|convex|react-router|zod)\/|\/web\/owner\/|\/convex\//;
  return {
    name: "guest-bundle-guard",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_, bundle) {
      const queue = Object.values(bundle).flatMap((file) =>
        file.type === "chunk" && file.isEntry && file.facadeModuleId?.endsWith("guest.html")
          ? [file.fileName]
          : [],
      );
      if (queue.length === 0) this.error("The guest page is missing from the build.");
      const reachable = new Set(queue);
      for (const name of reachable) {
        const file = bundle[name];
        if (file?.type !== "chunk") continue;
        const leak = file.moduleIds.find((id) => forbidden.test(id.replaceAll("\\", "/")));
        if (leak) this.error(`The guest page must not include ${leak}`);
        for (const next of [...file.imports, ...file.dynamicImports]) reachable.add(next);
      }
    },
  };
}

/** Puts web/start.js into both pages, before anything that it has to notice. */
function startScript(): Plugin {
  return {
    name: "start-script",
    transformIndexHtml: {
      order: "post",
      handler: (html) => {
        const script = `<script>${readFileSync("web/start.js", "utf8")}</script>`;
        return html.replace("<!-- web/start.js -->", () => script);
      },
    },
  };
}

export default defineConfig({
  // A fixed port keeps the links printed by `npm run seed` correct.
  server: { port: 5190, strictPort: true },
  plugins: [
    // First, so that it answers before the Worker does.
    localSignIn(),
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./web/paraglide",
      strategy: ["baseLocale"],
      emitReadme: false,
    }),
    react(),
    tailwindcss(),
    cloudflare(),
    guestBundleGuard(),
    startScript(),
  ],
  environments: {
    client: {
      build: { rolldownOptions: { input: { owner: "index.html", guest: "guest.html" } } },
    },
  },
});
