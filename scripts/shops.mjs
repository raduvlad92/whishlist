// Stands in for the shops whose pages we can read. It has whatever is asked for. A word in the
// address says what is special about a page, such as ".../slow-toy-train-12345678/".
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

const PORT = 4175;
export const SHOP_PROXY = `http://127.0.0.1:${PORT}`;

const origins = {
  hugendubel: "https://www.hugendubel.de",
  ikea_de: "https://www.ikea.com",
  tchibo: "https://www.tchibo.de",
  zalando_de: "https://www.zalando.de",
  zalando_it: "https://www.zalando.it",
};

const offer = (price) => ({
  "@type": "Offer",
  availability: "https://schema.org/InStock",
  price,
  priceCurrency: "EUR",
});

function pageFor(words) {
  const name = `${words.filter((word) => /^[a-z]+$/.test(word)).join(" ")}, from the shop`;
  const prices = words.includes("sizes") ? ["19.99", "24.99"] : ["19.99"];
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: name[0].toUpperCase() + name.slice(1),
    offers: words.includes("unpriced") ? [] : prices.map(offer),
  };
  const data = `<script type="application/ld+json">${JSON.stringify(product)}</script>`;
  return `<!doctype html><title>${name}</title>${words.includes("empty") ? "" : data}`;
}

export function startShops() {
  /** How many requests each shop is answering right now, and the most it ever had at once. */
  const active = {};
  const most = {};
  const server = createServer(async (request, response) => {
    if (request.url === "/most") return response.end(JSON.stringify(most));
    const [, shop, path] = /^\/([a-z_]+)(\/.*)$/.exec(request.url);
    const words = path
      .replace(/\/$/, "")
      .split("/")
      .at(-1)
      .split(/[-_.?]/);
    active[shop] = (active[shop] ?? 0) + 1;
    most[shop] = Math.max(most[shop] ?? 0, active[shop]);
    await wait(words.includes("slow") ? 4_000 : 50);
    active[shop]--;
    if (words.includes("gone")) return response.writeHead(404).end();
    if (words.includes("broken")) return response.writeHead(500).end();
    if (words.includes("moved")) {
      const Location = `${origins[shop]}${path.replace("moved-", "")}`;
      return response.writeHead(301, { Location }).end();
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(pageFor(words));
  });
  server.listen(PORT, "127.0.0.1");
  // Whatever was started with it decides when this ends.
  server.unref();
}
