import { expect, test } from "vitest";
import { isPasted, readPaste, titleFromLink } from "../../shared/paste.ts";

const urls = (text: string) => readPaste(text).map(({ url }) => url);
const titles = (text: string) => readPaste(text).map(({ title }) => title);

test("one link, a list and a message all work", () => {
  const moon = "https://example.com/moon";
  const mars = "https://example.com/mars";
  expect(urls(moon)).toEqual([moon]);
  expect(urls(`${moon}\r\n\n  ${mars}\n`)).toEqual([moon, mars]);
  expect(urls(`${moon}, ${mars}`)).toEqual([moon, mars]);
  expect(urls(`${moon},${mars};${moon}`)).toEqual([moon, mars, moon]);
  expect(urls(`He would love <${moon}> (or ${mars}). Thanks!`)).toEqual([moon, mars]);
  expect(urls("www.example.com/moon example.com/mars?size=500")).toEqual([
    "https://www.example.com/moon",
    "https://example.com/mars?size=500",
  ]);
  expect(urls("https://example.com/planet_(toy)")).toEqual(["https://example.com/planet_(toy)"]);
});

test("nothing disappears, whether we can use it or not", () => {
  const text = [
    "Leo’s list:",
    "https://example.com/moon?utm_source=chat",
    "http://old.example.com/mars",
    "A football",
    "https://127.0.0.1/admin",
  ].join("\n");
  expect(readPaste(text)).toEqual([
    { text: "Leo’s list:", title: "Leo’s list", url: "" },
    {
      text: "https://example.com/moon?utm_source=chat",
      title: "",
      url: "https://example.com/moon",
    },
    { text: "http://old.example.com/mars", title: "", url: "http://old.example.com/mars" },
    { text: "A football", title: "A football", url: "" },
    { text: "https://127.0.0.1/admin", title: "", url: "https://127.0.0.1/admin" },
  ]);
  expect(readPaste(" \n\n ")).toEqual([]);
  // What does not fit is kept as text and read again later, with the same result.
  for (const row of readPaste(`${text}\nfirst https://example.com/a then https://example.com/b end`)) {
    expect(readPaste(row.text)).toEqual([row]);
  }
});

test("words beside a link become its name", () => {
  expect(titles("LEGO fire station: https://example.com/p/1")).toEqual(["LEGO fire station"]);
  expect(titles("2. Moon puzzle - https://example.com/p/1")).toEqual(["Moon puzzle"]);
  expect(titles("https://example.com/p/1 Moon puzzle")).toEqual(["Moon puzzle"]);
  expect(titles("Moon https://example.com/1 Mars https://example.com/2")).toEqual(["Moon", "Mars"]);
  expect(titles(`${"long ".repeat(40)} https://example.com/1`)[0]!.length).toBeLessThanOrEqual(120);
});

test.each([
  ["https://www.example.com/de-de/product/fire-station-60320", "Fire station 60320"],
  ["https://example.com/LEGO-60320-Feuerwache/dp/B09BNSNV3Y/ref=sr_1_1", "LEGO 60320 Feuerwache"],
  ["https://example.com/de/p/billy-buecherregal-weiss-00263850/", "Billy buecherregal weiss"],
  ["https://example.com/_lego-city-feuerwache-2761234.html", "Lego city feuerwache"],
  ["https://example.com/jucarii/stație-de-pompieri/pd/D123/", "Stație de pompieri"],
  // Nothing to go by, so nothing is made up.
  ["https://example.com/", ""],
  ["https://example.com/item/12345", ""],
  ["https://example.com/artikeldetails/A1064321", ""],
  ["https://example.com/%E0%A4%A/x", ""],
])("suggests a name from %s", (url, title) => {
  expect(titleFromLink(url)).toBe(title);
});

test("a pasted link is noticed, also where there was one already", () => {
  const moon = "https://example.com/products/moon-lamp";
  const mars = "https://example.com/products/mars-rocket";
  expect(isPasted(moon, "")).toBe(true);
  expect(isPasted(mars, moon)).toBe(true);
  expect(isPasted(`${moon}?colour=blue`, moon)).toBe(true);
  // Someone types, or takes something away.
  expect(isPasted("h", "")).toBe(false);
  expect(isPasted(moon.replace("moon", "moons"), moon)).toBe(false);
  expect(isPasted("https://example.com/", moon)).toBe(false);
  expect(isPasted("", moon)).toBe(false);
  expect(isPasted(moon, moon)).toBe(false);
});
