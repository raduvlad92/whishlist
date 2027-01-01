import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { cloudflare } from "@cloudflare/vite-plugin";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { localSignIn } from "./scripts/localSignIn.ts";

/**
 * All the code of the guest page, compressed. More than this, and it gets slow on a weak phone. Each
 * of the seven languages takes about 8 KB of it. The list itself does not wait for any of this, see
 * web/guest/early.js.
 */
const GUEST_BUDGET_KB = 135;

/**
 * Fails the build if the guest page could load sign-in code or talk to Convex directly, or if it
 * has become too large.
 */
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
      let bytes = 0;
      for (const name of reachable) {
        const file = bundle[name];
        if (file?.type !== "chunk") continue;
        const leak = file.moduleIds.find((id) => forbidden.test(id.replaceAll("\\", "/")));
        if (leak) this.error(`The guest page must not include ${leak}`);
        bytes += gzipSync(file.code).length;
        for (const next of [...file.imports, ...file.dynamicImports]) reachable.add(next);
      }
      const size = Math.round(bytes / 1000);
      if (size > GUEST_BUDGET_KB) {
        this.error(`The guest page has ${size} KB of code, more than ${GUEST_BUDGET_KB} KB.`);
      }
    },
  };
}

/** Puts scripts that can't wait for the app into the pages themselves, where they are named. */
function inlineScripts(): Plugin {
  return {
    name: "inline-scripts",
    transformIndexHtml: {
      order: "post",
      handler: (html) =>
        html.replace(
          /<!-- (web\/.+\.js) -->/g,
          (_, file) => `<script>${readFileSync(file, "utf8")}</script>`,
        ),
    },
  };
}

/**
 * Asks for the letters together with the page. Otherwise they only start once the styles are here,
 * and every text changes its shape after people have begun to read.
 */
function earlyLetters(): Plugin {
  return {
    name: "early-letters",
    transformIndexHtml: {
      order: "post",
      handler: (_, { bundle }) =>
        Object.keys(bundle ?? {})
          .filter((name) => /gabarito-latin-wght-normal.*\.woff2$/.test(name))
          .map((name) => ({
            tag: "link",
            attrs: {
              rel: "preload",
              href: `/${name}`,
              as: "font",
              type: "font/woff2",
              crossorigin: true,
            },
            injectTo: "head" as const,
          })),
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
    // Nothing on this machine may use what belongs to the app online, or need a sign-in for that.
    cloudflare({ remoteBindings: false }),
    guestBundleGuard(),
    inlineScripts(),
    earlyLetters(),
  ],
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: { owner: "index.html", guest: "guest.html", privacy: "privacy.html" },
        },
      },
    },
  },
});
