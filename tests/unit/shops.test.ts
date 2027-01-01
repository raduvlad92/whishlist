import { expect, test } from "vitest";
import { readOpenProduct, readProduct } from "../../shared/productPage.ts";
import { mayRead } from "../../shared/robots.ts";
import { productPage } from "../../shared/shops.ts";

test.each([
  ["https://www.ikea.com/de/de/p/lamm-kuscheltier-weiss-12345678/#content", "ikea.com"],
  ["https://www.tchibo.de/products/123456789/warme-socken", "tchibo.de"],
  ["zalando.de/marke-shirt-print-black-na824g4ai-q11.html", "zalando.de"],
  ["https://shop.toys.example/products/train?variant=12&utm_source=x", "shop.toys.example"],
  ["https://toys.example/?product=12", "toys.example"],
  ["https://www.amazon.de/Wooden-Train/dp/B000000000/ref=sr_1_4?keywords=train&th=1", "amazon.de"],
  ["https://amzn.eu/d/abc1234", "amzn.eu"],
])("%s is a page that we look at", (link, shop) => {
  const page = productPage(link)!;
  expect(page.shop).toBe(shop);
  expect(page.address).toMatch(/^https:\/\/[^#]+$/);
  expect(page.address).not.toContain("utm_source");
  expect(productPage(page.address)).toEqual(page);
});

test.each([
  // Their terms forbid it.
  "https://www.ebay.it/itm/1",
  "https://www.ebay.co.uk/itm/1",
  "https://ebay.us/abc",
  "https://www.ikea.com/ro/ro/p/miel-12345678/",
  "https://www.libris.ro/carte",
  // Not about anything.
  "https://toys.example/",
  "https://www.amazon.de/s?k=train",
  "https://www.amazon.de/hz/wishlist/ls/ABCDEFGHIJKL",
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
  expect(productPage("https://myebay.de/x")).not.toBeNull();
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

test("links to Amazon are all about a number, however they look", () => {
  const address = (path: string) => productPage(`https://www.amazon.de${path}`)?.address;
  const short = "https://www.amazon.de/dp/B000000000";
  for (const path of [
    "/dp/B000000000",
    "/dp/B000000000?psc=1",
    "/Wooden-Train/dp/B000000000/ref=sr_1_4?crid=1&keywords=train",
    "/gp/product/B000000000/",
    "/gp/aw/d/B000000000",
  ]) {
    expect(address(path), path).toBe(short);
  }
  expect(address("/-/en/Wooden-Train/dp/B000000000")).toBe(
    "https://www.amazon.de/-/en/dp/B000000000",
  );
  expect(address("/dp/product-availability/B000000000")).toBeUndefined();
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

test("otto.de leaves the brand out of some names", () => {
  const link = "https://www.otto.de/p/winterjacke-S0/?variationId=S0A&promo=x";
  const named = (name: string) =>
    read(html(product(offer("45.99"), { name, brand: { name: "Marke" } })), link)?.title;
  expect(named("Winterjacke")).toBe("Marke Winterjacke");
  expect(named("MARKE Winterjacke")).toBe("MARKE Winterjacke");
  expect(productPage(link)?.address).toBe("https://www.otto.de/p/winterjacke-S0/?variationId=S0A");
});

test("a page that somebody has open may still have the price of another variant", () => {
  const link = "https://clothes.example/p/jacket/?variant=";
  const at = (address: string, text: string, loaded = address) =>
    readOpenProduct({ text, loaded }, productPage(address)!, TODAY);
  const open = (shown: string, ...offers: [string, string][]) => {
    const all = offers.map(([id, price]) => offer(price, { url: `${link}${id}` }));
    return at(`${link}${shown}`, html(product(all)), `${link}a`);
  };
  expect(open("a", ["a", "55.39"])).toMatchObject({
    product: { price: euros(5539) },
    isOutdated: false,
  });
  // They picked another size, and only the address has changed.
  expect(open("b", ["a", "55.39"])).toMatchObject({
    product: { title: "Warm socks", price: null, hasSeveralPrices: false },
    isOutdated: true,
  });
  expect(open("b", ["a", "55.39"], ["b", "55.19"])).toMatchObject({
    product: { price: euros(5519) },
    isOutdated: false,
  });

  // No size was in the address at first, so nothing says which one the price is for.
  const first = "https://clothes.example/p/jacket/";
  const plain = html(product(offer("9", { url: first })));
  expect(at(first, plain)?.product.price).toEqual(euros(900));
  expect(at(`${first}?from=mail`, plain)?.product.price).toEqual(euros(900));
  expect(at(`${link}b`, plain, first)).toMatchObject({
    product: { price: null },
    isOutdated: true,
  });
  expect(at(`${link}b`, html(product(offer("9"))), first)?.isOutdated).toBe(true);
  // The shop only tidied up its address.
  expect(at(first, plain, `${first}?from=mail`)?.isOutdated).toBe(false);

  // A shop that goes from product to product without loading a page may keep the first one.
  const hat = "https://clothes.example/p/hat/";
  expect(at(hat, plain, first)).toBeNull();
  const named = `<meta property="og:url" content="${hat}"><meta property="og:title" content="Hat">`;
  expect(at(hat, named, first)).toMatchObject({ product: { title: "Hat" }, isOutdated: false });
  expect(at(hat, html(product(offer("9"))), "")).toBeNull();
  expect(at(first, "<p>Nothing</p>")).toBeNull();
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

/** What Amazon's pages have in them, as far as we read it. */
const amazon = (more: Partial<Record<"number" | "family" | "price" | "shown" | "unit", string>>) => {
  const { number = "B000000001", family = "B000000009", price = "12.5", ...rest } = more;
  const { shown = price, unit = "EUR" } = rest;
  const basket = (what: string, value: string) =>
    `<input type="hidden" name="items[0.base][customerVisiblePrice][${what}]" value="${value}" id="${what}"/>`;
  const picture = (name: string, best: string) =>
    `{"hiRes":${best},"thumb":"https://m.example/${name}_S.jpg","large":"https://m.example/${name}_L.jpg"}`;
  return `
    <span id="productTitle" class="a-size-medium">   Wooden train &amp; rails  </span>
    <script>data = { 'colorImages': { 'initial': [${picture("a", '"https://m.example/a_XL.jpg"')},${picture("b", "null")}]},
    "parentAsin" : "${family}" }</script>
    <form id="addToCart">${price && basket("amount", price) + basket("currencyCode", unit)}
    <input type="hidden" id="ASIN" name="ASIN" value="${number}"></form>
    <form id="addToCart">${basket("amount", "9.99")}${basket("currencyCode", unit)}</form>
    ${shown && `<input type="hidden" id="twister-plus-price-data-price" value="${shown}" />`}
    <div id="feature-bullets" class="a-section"> <hr/> <ul class="a-list">
      <li><span> It is made of wood </span></li> <li><span>It goes around!</span></li>
    </ul></div>`;
};

test("Amazon keeps what it knows in places of its own", () => {
  const link = "https://www.amazon.de/dp/B000000001";
  expect(read(amazon({}), link)).toEqual({
    title: "Wooden train & rails",
    about: "It is made of wood. It goes around!",
    price: euros(1250),
    hasSeveralPrices: false,
    pictures: ["https://m.example/a_XL.jpg", "https://m.example/b_L.jpg"],
  });
  const without = amazon({}).replace(/<div id="feature-bullets".*/s, "");
  const facts = '<h3 class="product-facts-title"> About </h3> <ul><li>Warm</li></ul>';
  expect(read(without + facts, link)?.about).toBe("Warm.");
  const book = `<div id="bookDescription_feature_div" class="x"><div><p>About a</p><p>witch.</p>
    </div><div class="a-expander-header">Read more</div></div>`;
  expect(read(without + book, link)?.about).toBe("About a witch.");
  // That list is far away, so it belongs to something else.
  const far = `<div id="feature-bullets"></div>${" ".repeat(2_000)}<ul><li>Find a gift</li></ul>`;
  expect(read(without + far, link)?.about).toBeNull();
});

test("a page at Amazon is only about the number in the link, or about one of its variants", () => {
  const link = "https://www.amazon.de/dp/B000000001";
  expect(read(amazon({ number: "B000000002" }), link)).toBeNull();
  expect(read(amazon({ number: "B000000002", family: "B000000001" }), link)).toMatchObject({
    price: euros(1250),
  });
  expect(read("<title>Amazon</title>", link)).toBeNull();
});

test("a price at Amazon is only taken if it is clear", () => {
  const price = (more: Parameters<typeof amazon>[0], shop = "amazon.de") =>
    read(amazon(more), `https://www.${shop}/dp/B000000001`)!.price;
  expect(price({ price: "1299.0", shown: "1299" })).toEqual(euros(129900));
  // The second form is about a used one.
  expect(price({ price: "" })).toBeNull();
  expect(price({ shown: "" })).toBeNull();
  expect(price({ price: "7.0958187", shown: "9.05" })).toBeNull();
  // Visitors from abroad see some prices converted.
  expect(price({}, "amazon.co.uk")).toBeNull();
  expect(price({ unit: "GBP" }, "amazon.co.uk")).toEqual({ amountMinor: 1250, currency: "GBP" });
  expect(price({}, "amazon.pl")).toBeNull();
});
