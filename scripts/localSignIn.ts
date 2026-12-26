import { readFileSync } from "node:fs";
import type { Connect, Plugin } from "vite";
import { signOwnerToken } from "./ownerToken.ts";

/**
 * Hands out sign-in tokens for `npm run dev` and the browser tests. It is part of Vite's own
 * server and not of the build, so nothing like it exists in a deployed app.
 */
export function localSignIn(): Plugin {
  const handle: Connect.NextHandleFunction = async (request, response, next) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/__local/token") return next();
    const { ownerPrivateJwk } = JSON.parse(readFileSync(".local/keys.json", "utf8"));
    const name = url.searchParams.get("name") ?? "";
    response.setHeader("Cache-Control", "no-store");
    const minutesAgo = Number(url.searchParams.get("minutesAgo"));
    response.end(await signOwnerToken(ownerPrivateJwk, name, minutesAgo));
  };
  return {
    name: "local-sign-in",
    configureServer: ({ middlewares }) => void middlewares.use(handle),
    configurePreviewServer: ({ middlewares }) => void middlewares.use(handle),
  };
}
