import { expect, test } from "vitest";
import { parseShopLink, shopHost } from "../../shared/shopLink.ts";

test.each([
  ["https://www.example.com/moon", "https://www.example.com/moon"],
  ["  https://example.com/moon\n", "https://example.com/moon"],
  ["example.com/moon", "https://example.com/moon"],
  ["https://EXAMPLE.com", "https://example.com/"],
  ["https://example.com:443/moon", "https://example.com/moon"],
  ["https://spielwaren.müller.de/mond", "https://spielwaren.xn--mller-kva.de/mond"],
])("accepts %j", (typed, link) => {
  expect(parseShopLink(typed)).toBe(link);
});

test.each([
  "",
  "moon puzzle",
  "http://example.com/moon",
  "javascript:alert(1)",
  "JavaScript:alert(1)//example.com",
  "data:text/html,<script>alert(1)</script>",
  "file:///c:/moon",
  "https://user:password@example.com/moon",
  "https://example.com@evil.example/moon",
  "https://example.com:8443/moon",
  "https://localhost/moon",
  "https://printer.local/moon",
  "https://shop.internal/moon",
  "https://127.0.0.1/moon",
  "https://2130706433/moon",
  "https://0x7f.1/moon",
  "https://169.254.169.254/latest/meta-data",
  "https://[::1]/moon",
  "https://example/moon",
  "https://example.com/moon https://example.com/mars",
  "https://example.com/moon\nhttps://example.com/mars",
  `https://example.com/${"m".repeat(2_048)}`,
])("refuses %j", (typed) => {
  expect(parseShopLink(typed)).toBeNull();
});

test.each([
  ["?utm_source=chat&utm_medium=social", ""],
  ["?colour=blue&utm_source=chat&size=M", "?colour=blue&size=M"],
  ["?fbclid=abc&variant=42&gclid=def&_gl=1*x", "?variant=42"],
  ["?pd_rd_w=abc&pf_rd_p=def&th=1&psc=1&ref_=xyz", "?th=1&psc=1"],
  // Written unusually, but it is the shop's business how.
  ["?color=dark%20red&size=S+M&attr[]=1&flag", "?color=dark%20red&size=S+M&attr[]=1&flag"],
  ["?a=1;b=2&UTM_Campaign=x", "?a=1;b=2"],
  // Names that merely look similar.
  ["?reference=7&utm=1&clid=2", "?reference=7&utm=1&clid=2"],
  ["?igshid=1#colour=red", "#colour=red"],
])("removes tracking from %s and keeps the variant", (typed, kept) => {
  const link = parseShopLink(`https://example.com/p/1${typed}`);
  expect(link).toBe(`https://example.com/p/1${kept}`);
  expect(parseShopLink(link!)).toBe(link);
});

test("a shop is recognised by its host, and look-alike letters stay visible", () => {
  expect(shopHost("https://www.example.com/moon")).toBe("example.com");
  expect(shopHost("https://shop.example.com/moon")).toBe("shop.example.com");
  // The first letter is Cyrillic.
  expect(shopHost(parseShopLink("https://аpple.com/moon")!)).toMatch(/^xn--/);
});
