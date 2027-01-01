// Stands in for the shops whose pages we read. It has whatever is asked for. A word in the address
// says what is special about a page, such as ".../slow-toy-train-12345678/".
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { crc32, deflateSync } from "node:zlib";

const PORT = 4175;
export const SHOP_PROXY = `http://127.0.0.1:${PORT}`;

/** Not shops, so they have no pages about products. Most tests only need a link that works. */
const EMPTY = /(?:^|\.)example\.(?:com|net|org)$/;
const ROBOTS = "User-agent: *\nDisallow: /*forbidden\n";

const offer = (price) => ({
  "@type": "Offer",
  availability: "https://schema.org/InStock",
  price,
  priceCurrency: "EUR",
});

function pageFor(words) {
  const name = `${words.filter((word) => /^[a-z]+$/.test(word)).join(" ")}, from the shop`;
  const title = name[0].toUpperCase() + name.slice(1);
  const about = "It comes in a box with a ribbon.";
  const prices = words.includes("sizes") ? ["19.99", "24.99"] : ["19.99"];
  const pictures = words.includes("plain") ? [] : ["/picture-wide.png", "/picture-tall.png"];
  if (words.includes("preview")) {
    const meta = { title, description: about, image: pictures[0], "price:amount": "19.99" };
    return Object.entries({ ...meta, "price:currency": "EUR" })
      .map(([key, value]) => `<meta property="og:${key}" content="${value}">`)
      .join("");
  }
  const product = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: title,
    description: about,
    image: pictures,
    offers: words.includes("unpriced") ? [] : prices.map(offer),
  };
  const data = `<script type="application/ld+json">${JSON.stringify(product)}</script>`;
  return `<!doctype html><title>${name}</title>${words.includes("empty") ? "" : data}`;
}

/** Amazon has a way of its own, see shared/amazon.ts. */
function amazonPage(number, origin) {
  const field = (name, value) => `<input type="hidden" id="${name}" name="${name}" value="${value}">`;
  const pictures = ["wide", "tall"].map((shape) => {
    const address = `${origin}/picture-${shape}.png`;
    return { hiRes: address, thumb: address, large: address };
  });
  return `<!doctype html><span id="productTitle"> Something from Amazon </span>
    <script>const data = { 'colorImages': { 'initial': ${JSON.stringify(pictures)} } };
    </script>
    ${field("items[0.base][customerVisiblePrice][amount]", "19.99")}
    ${field("items[0.base][customerVisiblePrice][currencyCode]", "EUR")}
    ${field("twister-plus-price-data-price", "19.99")}
    ${field("ASIN", number)}
    <div id="feature-bullets"><ul><li>It comes in a box with a ribbon.</li></ul></div>`;
}

/** A plain green picture. */
function png(width, height) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const result = Buffer.alloc(body.length + 8);
    result.writeUInt32BE(data.length, 0);
    result.set(body, 4);
    result.writeUInt32BE(crc32(body), body.length + 4);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  const row = Buffer.concat([Buffer.alloc(1), Buffer.alloc(width * 3, Buffer.from([40, 140, 90]))]);
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export function startShops() {
  /** How many requests each shop is answering right now, and the most it ever had at once. */
  const active = {};
  const most = {};
  const server = createServer(async (request, response) => {
    if (request.url === "/most") return response.end(JSON.stringify(most));
    const [, shop, path] = /^\/([a-z0-9.-]+)(\/.*)$/.exec(request.url);
    if (path.startsWith("/picture")) {
      response.writeHead(200, { "Content-Type": "image/png" });
      return response.end(path.includes("wide") ? png(600, 400) : png(400, 600));
    }
    const words = path
      .replace(/\/$/, "")
      .split("/")
      .at(-1)
      .split(/[-_.?]/);
    active[shop] = (active[shop] ?? 0) + 1;
    most[shop] = Math.max(most[shop] ?? 0, active[shop]);
    await wait(words.includes("slow") ? 4_000 : 50);
    active[shop]--;
    if (path === "/robots.txt") return response.end(ROBOTS);
    if (words.includes("gone") || EMPTY.test(shop)) return response.writeHead(404).end();
    if (words.includes("broken")) return response.writeHead(500).end();
    if (words.includes("moved")) {
      const Location = `https://${shop}${path.replace("moved-", "")}`;
      return response.writeHead(301, { Location }).end();
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    const number = /^\/dp\/(\w{10})$/.exec(path)?.[1];
    response.end(number ? amazonPage(number, `https://${shop}`) : pageFor(words));
  });
  server.listen(PORT, "127.0.0.1");
  // Whatever was started with it decides when this ends.
  server.unref();
}
