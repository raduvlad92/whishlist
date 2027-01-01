import { expect, test } from "vitest";
import { readProduct } from "../../shared/productPage.ts";
import { mayRead } from "../../shared/robots.ts";
import { productPage } from "../../shared/shops.ts";

test.each([
  ["https://www.ikea.com/de/de/p/lamm-kuscheltier-weiss-12345678/#content", "ikea.com"],
  ["https://www.tchibo.de/products/123456789/warme-socken", "tchibo.de"],
  ["zalando.de/marke-shirt-print-black-na824g4ai-q11.html", "zalando.de"],
  ["https://shop.toys.example/products/train?variant=12&utm_source=x", "shop.toys.example"],
  ["https://toys.example/?product=12", "toys.example"],
])("%s is a page that we look at", (link, shop) => {
  const page = productPage(link)!;
  expect(page.shop).toBe(shop);
  expect(page.address).toMatch(/^https:\/\/[^#]+$/);
  expect(page.address).not.toContain("utm_source");
  expect(productPage(page.address)).toEqual(page);
});

test.each([
  // Their terms forbid it.
  "https://www.amazon.de/dp/B000000000",
  "https://www.amazon.co.uk/dp/B000000000",
  "https://amzn.to/abc",
  "https://www.ebay.it/itm/1",
  "https://www.ikea.com/ro/ro/p/miel-12345678/",
  "https://www.libris.ro/carte",
  // Not about anything.
  "https://toys.example/",
  // Nowhere that only we could reach.
  "http://toys.example/train",
  "https://127.0.0.1/train",
  "https://localhost/train",
  "https://printer.local/train",
  "https://toys.example:8443/train",
  "https://me:secret@toys.example/train",
])("%s is left alone", (link) => {
  expect(productPage(link)).toBeNull();
});

test("a shop that only looks like one that we leave alone is not", () => {
  expect(productPage("https://myamazon.de/x")).not.toBeNull();
  expect(productPage("https://www.ikea.com/it/it/p/agnello-12345678/")).not.toBeNull();
});

test("some shops want us to ask for nothing but the variant", () => {
  const socks = "https://www.tchibo.de/products/1/socken";
  expect(productPage(`${socks}?cs=1&article_id=22&vt=3&x=4`)?.address).toBe(
    `${socks}?article_id=22`,
  );
  expect(productPage(`${socks}?article_id=`)?.address).toBe(socks);
  const shirt = "https://www.zalando.de/marke-shirt-black-na824g4ai-q11.html";
  expect(productPage(`${shirt}?size=122%2F128&foo=1`)?.address).toBe(`${shirt}?size=122%2F128`);
});

test("a shop's robots.txt decides what we read", () => {
  const at = (path: string) => `https://toys.example${path}`;
  const robots = `
    User-agent: *   # everyone
    Disallow: /search
    Disallow: /*?sort=
    Disallow: /*.pdf$
    Disallow: /private*/inside
    Allow: /search/help
    Disallow:
    Sitemap: https://toys.example/sitemap.xml

    User-agent: BadBot
    User-agent: WorseBot
    Disallow: /`;
  for (const path of ["/", "/train", "/search/help", "/a.pdf?x", "/private/x", "/train?size=1"]) {
    expect(mayRead(robots, at(path)), path).toBe(true);
  }
  for (const path of ["/search", "/searching", "/toys?sort=1", "/a.pdf", "/private-1/x/inside"]) {
    expect(mayRead(robots, at(path)), path).toBe(false);
  }
  expect(mayRead("", at("/train"))).toBe(true);
  expect(mayRead("<!doctype html><p>Not found</p>", at("/train"))).toBe(true);
  // Rules for us replace those for everyone, and a tie goes to the friendlier one.
  const named = "User-agent: *\nDisallow: /\nUser-agent: linkpreview/2\nDisallow: /x\nAllow: /x";
  expect(mayRead(named, at("/train"))).toBe(true);
  expect(mayRead(named, at("/x"))).toBe(true);
  expect(mayRead("User-agent: *\nDisallow: /", at("/train"))).toBe(false);
  expect(mayRead("User-agent: *\nDisallow: /$", at("/train"))).toBe(true);
});

const TODAY = "2026-12-26";
const html = (...data: unknown[]) =>
  `<!doctype html><title>A shop</title>${data
    .map((item) => `<script type="application/ld+json">${JSON.stringify(item)}</script>`)
    .join("<p>€1.00</p>")}`;
const offer = (price: unknown, more: object = {}) => ({
  "@type": "Offer",
  price,
  priceCurrency: "EUR",
  ...more,
});
const product = (offers: unknown, more: object = {}) => ({
  "@context": "https://schema.org/",
  "@type": "Product",
  name: "Warm socks",
  offers,
  ...more,
});
const read = (page: string, link = "https://www.tchibo.de/products/1/socken") =>
  readProduct(page, productPage(link)!, TODAY);
const euros = (amountMinor: number) => ({ amountMinor, currency: "EUR" });

test("a page about one product gives its name and price", () => {
  const price = { price: euros(1299), hasSeveralPrices: false };
  const found = { title: "Warm socks", about: null, pictures: [], ...price };
  expect(read(html(product(offer("12.99"))))).toEqual(found);
  expect(
    read(html({ "@type": "BreadcrumbList" }, product([offer(12.99), offer("12.990")]))),
  ).toEqual(found);
  expect(read(html([product(offer("12.99"))]))).toEqual(found);
  expect(read(html({ "@graph": [product(offer("12.99"))] }))).toEqual(found);
  const others = `<script>{"@type":"Product"}</script><SCRIPT nonce=a type='application/ld+json'>`;
  expect(read(`${others}${JSON.stringify(product(offer("12.99")))}</SCRIPT>`)).toEqual(found);
});

test("nothing is made up from a page that does not say it clearly", () => {
  expect(read("")).toBeNull();
  expect(read("<title>Warm socks</title><b>€12.99</b>")).toBeNull();
  expect(read('<script type="application/ld+json">{"@type": "Product"</script>')).toBeNull();
  expect(read(html(product(offer("12.99"), { name: " " })))).toBeNull();
  // Which one was meant?
  const other = product(offer("15.99"), { name: "Cold socks" });
  expect(read(html(product(offer("12.99")), other))).toBeNull();
});

test("among several products, the one that the page is about counts", () => {
  const link = "https://toys.example/products/train";
  const other = product(offer("15.99"), { name: "Cold socks", url: "/products/socks" });
  const train = product(offer("12.99"), { name: "Train", url: "/products/train/?v=1" });
  expect(read(html(other, train), link)).toMatchObject({ title: "Train", price: euros(1299) });
  const named = { ...train, url: undefined };
  const title = '<meta property="og:title" content="Train | Toys"><meta property="og:site_name" content="Toys">';
  expect(read(title + html(other, named), link)).toMatchObject({ price: euros(1299) });
  // The same one twice, as some pages have it.
  const again = { ...train, offers: undefined, image: "/train.jpg" };
  expect(read(html(other, train, again), link)).toMatchObject({
    price: euros(1299),
    pictures: ["https://toys.example/train.jpg"],
  });
  const page = { "@type": "ItemPage", mainEntity: train };
  expect(read(html(page), link)).toMatchObject({ title: "Train" });
});

test("a page can say what it is about without any structured data", () => {
  const meta = (values: Record<string, string>) =>
    Object.entries(values)
      .map(([name, content]) => `<meta content='${content}' property="${name}" />`)
      .join("\n");
  const link = "https://toys.example/train";
  const values = {
    "og:site_name": "Toys",
    "og:title": "Wooden train – Toys",
    "og:description": "It goes > 3 &amp; faster.",
    "og:image": "//cdn.toys.example/train.jpg?a=1&amp;b=2",
    "product:price:amount": "1.299,00",
    "product:price:currency": "EUR",
  };
  expect(read(meta(values), link)).toEqual({
    title: "Wooden train",
    about: "It goes > 3 & faster.",
    price: euros(129900),
    hasSeveralPrices: false,
    pictures: ["https://cdn.toys.example/train.jpg?a=1&b=2"],
  });
  const beside = `${meta({ "og:title": "Train" })}<meta itemprop=priceCurrency content=EUR>`;
  const priced = (...prices: string[]) =>
    read(beside + prices.map((price) => `<meta itemprop="price" content="${price}">`).join(""), link);
  expect(priced("12.5", "12.5")?.price).toEqual(euros(1250));
  // One of them is another product.
  expect(priced("12.50", "9.00")?.price).toBeNull();
  // Structured data says more, and only leaves out what it has not.
  const both = read(meta(values) + html(product(undefined)), link);
  expect(both).toMatchObject({ title: "Warm socks", price: euros(129900) });
  expect(both?.pictures).toHaveLength(1);
});

test("a description is cleaned up and ends with a sentence", () => {
  const about = (description: string) =>
    read(html(product(offer("1"), { description })))?.about ?? null;
  expect(about("&lt;p&gt;Soft.&lt;/p&gt;<ul><li>Warm &amp; dry</li></ul>")).toBe("Soft. Warm & dry");
  expect(about("  ")).toBeNull();
  expect(about("Warm socks")).toBeNull();
  const sentence = `It has ${"very ".repeat(18)}many parts.`;
  const long = about(Array.from({ length: 6 }, () => sentence).join(" "))!;
  expect(long).toBe(Array.from({ length: 2 }, () => sentence).join(" "));
  // The shop cut this one off itself.
  expect(about(`${sentence} You…`)).toBe(sentence);
  const endless = about("word ".repeat(200))!;
  expect(endless).toMatch(/ word…$/);
  expect(endless.length).toBeLessThanOrEqual(300);
});

test("pictures are taken from wherever a shop puts them, and only from public addresses", () => {
  const link = "https://toys.example/products/train?colour=red";
  const pictures = (image: unknown, more: object = {}) =>
    read(html(product(offer("1"), { image, ...more })), link)?.pictures;
  expect(pictures("/a.jpg")).toEqual(["https://toys.example/a.jpg"]);
  expect(
    pictures([
      { "@type": "ImageObject", url: "http://toys.example/a.jpg" },
      { contentUrl: "https://cdn.toys.example/b.jpg", url: "https://toys.example/page" },
      "https://toys.example/a.jpg",
      "https://127.0.0.1/c.jpg",
      "data:image/png;base64,AAAA",
      "https://toys.example:8080/d.jpg",
      null,
      7,
    ]),
  ).toEqual(["https://toys.example/a.jpg", "https://cdn.toys.example/b.jpg"]);
  // The one in the colour of the link comes first.
  const variant = (colour: string) => ({
    "@type": "Product",
    url: `/products/train?colour=${colour}`,
    image: `/${colour}.jpg`,
    offers: offer("1"),
  });
  const group = {
    "@type": "ProductGroup",
    name: "Train",
    image: "/all.jpg",
    hasVariant: [variant("blue"), variant("red")],
  };
  expect(read(html(group), link)?.pictures).toEqual([
    "https://toys.example/red.jpg",
    "https://toys.example/all.jpg",
  ]);
});

test.each([
  ["no offer", undefined],
  ["no price", offer(undefined)],
  ["nothing to pay", offer("0.00")],
  ["thousands that could be a fraction", offer("1.299")],
  ["a range", offer("12.99-15.99")],
  ["a currency that lists can't have", { ...offer("12.99"), priceCurrency: "CHF" }],
])("%s means no price", (_, offers) => {
  expect(read(html(product(offers)))).toMatchObject({
    title: "Warm socks",
    price: null,
    hasSeveralPrices: false,
  });
});

test("of several prices, the lowest one that can be bought counts", () => {
  const soldOut = { availability: "https://schema.org/OutOfStock" };
  const found = (offers: unknown) => {
    const { price, hasSeveralPrices } = read(html(product(offers)))!;
    return { price, hasSeveralPrices };
  };
  const lowest = { price: euros(1299), hasSeveralPrices: true };
  expect(found([offer("19.99"), offer("12.99"), offer("9.99", soldOut)])).toEqual(lowest);
  const range = { "@type": "AggregateOffer", priceCurrency: "EUR", lowPrice: 12.99 };
  expect(found({ ...range, highPrice: "1,299.00" })).toEqual(lowest);
  expect(found(range)).toEqual({ ...lowest, hasSeveralPrices: false });
  const inside = { ...range, lowPrice: 1, offers: [offer("12.99"), offer("15")] };
  expect(found(inside)).toEqual(lowest);
  // Nothing says which of these is for whom.
  const dollars = { ...offer("9.99"), priceCurrency: "USD" };
  expect(found([offer("12.99"), dollars])).toEqual({ price: null, hasSeveralPrices: true });
});

test("the usual price counts, not the old one, the one for members or the one per kilogram", () => {
  const spec = (price: string, more: object = {}) => ({
    "@type": "UnitPriceSpecification",
    price,
    priceCurrency: "EUR",
    ...more,
  });
  const offered = (...priceSpecification: object[]) =>
    read(html(product({ "@type": "Offer", priceSpecification })))?.price;
  const old = spec("3.99", { priceType: "https://schema.org/StrikethroughPrice" });
  const member = spec("1.99", { validForMemberTier: { "@type": "MemberProgramTier" } });
  const perKilogram = spec("9.99", { referenceQuantity: { value: 1, unitCode: "KGM" } });
  const now = spec("2.99", { validFrom: "2026-09-01Z", validThrough: "2027-08-31Z" });
  const later = spec("0.99", { validFrom: "2026-12-27Z" });
  const over = spec("0.89", { validThrough: "2026-12-25T23:59:59Z" });
  expect(offered(old, member, perKilogram, now, later, over)).toEqual(euros(299));
  expect(offered(old, member)).toBeNull();
  expect(offered(now, spec("4.99"))).toBeNull();
  const both = product({ ...offer("17.99"), priceSpecification: spec("15.29") });
  expect(read(html(both))?.price).toEqual(euros(1799));
});

test("a price that depends on the variant is only taken for the one that was linked", () => {
  const link = "https://www.tchibo.de/products/1/kaffee";
  const at = (id: number) => ({ url: `/products/1/kaffee?article_id=${id}` });
  const coffee = (shown: number) =>
    html(product([offer("3.69", at(1)), offer("11.99", at(2)), offer("56.99", at(3))], at(shown)));
  expect(read(coffee(1), link)?.price).toEqual(euros(369));
  expect(read(coffee(2), `${link}?article_id=2`)?.price).toEqual(euros(1199));
  // The shop has no number 9 any more and shows its first one instead.
  expect(read(coffee(1), `${link}?article_id=9`)).toBeNull();

  const shirt = "https://www.zalando.de/marke-shirt-black-na824g4ai-q11.html";
  const sizes = (...offers: [string, object][]) =>
    html({
      "@type": "ProductGroup",
      name: "Shirt - black",
      brand: { "@type": "Brand", name: "Marke" },
      url: shirt,
      hasVariant: offers.map(([size, offers]) => ({
        "@type": "Product",
        url: `${shirt}?size=${size}`,
        offers,
      })),
    });
  const soldOut = { availability: "https://schema.org/OutOfStock" };
  const several = sizes(["116", offer("19")], ["122/128", offer("24")]);
  expect(read(several, shirt)).toMatchObject({
    title: "Marke Shirt - black",
    price: euros(1900),
    hasSeveralPrices: true,
  });
  expect(read(several, `${shirt}?size=122%2F128`)?.price).toEqual(euros(2400));
  const last = sizes(["116", offer("19")], ["122/128", offer("24", soldOut)]);
  expect(read(last, shirt)?.price).toEqual(euros(1900));
  expect(read(sizes(["116", offer("19", soldOut)]), shirt)?.price).toEqual(euros(1900));
});

test("names are cleaned up and fit into the field", () => {
  const named = (name: string, more = {}) =>
    read(html(product(offer("1"), { name, ...more })))?.title;
  expect(named("  Tom &amp; Jerry&#39;s\n\u0007 &quot;Caf&#xE9;&quot; &unknown; ")).toBe(
    `Tom & Jerry's "Café" &unknown;`,
  );
  const long = named(`${"wooden ".repeat(16)}train - with ${"many ".repeat(9)}parts`)!;
  expect(long.length).toBeLessThanOrEqual(120);
  expect(long).toMatch(/ train$/);
  expect(named("x".repeat(300))).toHaveLength(120);
  // Only some shops leave the brand out of the name.
  expect(named("Socks", { brand: { name: "Marke" } })).toBe("Socks");
});
