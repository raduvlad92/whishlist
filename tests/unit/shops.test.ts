import { expect, test } from "vitest";
import { readProduct } from "../../shared/productPage.ts";
import { productPage, type ShopId } from "../../shared/shops.ts";

test.each([
  ["https://www.ikea.com/de/de/p/lamm-kuscheltier-weiss-12345678/", "ikea_de"],
  ["https://www.ikea.com/de/de/p/regal-weiss-s12345678/#content", "ikea_de"],
  ["https://www.tchibo.de/products/123456789/warme-socken", "tchibo"],
  [
    "https://www.hugendubel.de/de/buch_gebunden/a_b-ein_buch-123-produkt-details.html",
    "hugendubel",
  ],
  ["zalando.de/marke-shirt-print-black-na824g4ai-q11.html", "zalando_de"],
  ["https://www.zalando.it/marca-felpa-nera-na824g4ai-q11.html", "zalando_it"],
] satisfies [string, ShopId][])("%s is a page we can read", (link, shop) => {
  const page = productPage(link)!;
  expect(page.shop).toBe(shop);
  expect(page.address).toMatch(/^https:\/\/www\./);
  expect(productPage(page.address)).toEqual(page);
});

test.each([
  // Not about one product.
  "https://www.ikea.com/de/de/cat/spielzeug-12345/",
  "https://www.tchibo.de/search?q=socken",
  "https://www.hugendubel.de/de/account",
  "https://www.zalando.de/kinder/",
  // Shops that nobody has checked, also when they look alike.
  "https://www.ikea.com/it/it/p/agnello-peluche-bianco-12345678/",
  "https://www.zalando.ro/marca-tricou-negru-na824g4ai-q11.html",
  "https://www.tchibo.de.example.com/products/123456789/warme-socken",
  "https://shop.tchibo.de/products/123456789/warme-socken",
  "http://www.tchibo.de/products/123456789/warme-socken",
  "https://example.com/?next=https://www.tchibo.de/products/123456789/warme-socken",
])("%s is left alone", (link) => {
  expect(productPage(link)).toBeNull();
});

test("a request says which variant is meant, and nothing else about where the link is from", () => {
  const socks = "https://www.tchibo.de/products/1/socken";
  expect(productPage(`${socks}?cs=1&article_id=22&vt=3&x=4`)?.address).toBe(
    `${socks}?article_id=22`,
  );
  expect(productPage(`${socks}?wishlist=leo#reviews`)?.address).toBe(socks);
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
  const found = { title: "Warm socks", price: euros(1299), hasSeveralPrices: false };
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
  expect(read(html(product(offer("12.99")), product(offer("15.99"))))).toBeNull();
});

test.each([
  ["no offer", undefined],
  ["no price", offer(undefined)],
  ["nothing to pay", offer("0.00")],
  ["thousands written for people", offer("1,299.00")],
  ["a range", offer("12.99-15.99")],
  ["a currency that lists can't have", { ...offer("12.99"), priceCurrency: "CHF" }],
])("%s means no price", (_, offers) => {
  expect(read(html(product(offers)))).toEqual({
    title: "Warm socks",
    price: null,
    hasSeveralPrices: false,
  });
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
  expect(read(several, shirt)).toEqual({
    title: "Marke Shirt - black",
    price: null,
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
