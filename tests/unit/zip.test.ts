import { expect, test } from "vitest";
import { pictureName } from "../../web/owner/collect.ts";
import { zip } from "../../web/owner/zip.ts";
import { unzip } from "../fixtures/unzip.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

test("other programs find every file in it, just as it was", async () => {
  const picture = Uint8Array.from({ length: 70_000 }, (_, index) => (index * index) & 0xff);
  const files = [
    { name: "wishlist.json", content: bytes("{}") },
    { name: "pictures/1 Müsli für Ștefan 🎁.webp", content: picture },
    { name: "pictures/2.webp", content: bytes("") },
  ];
  const file = zip(files, new Date(2027, 2, 14, 18, 45, 30));
  expect(file.type).toBe("application/zip");
  const all = Buffer.from(await file.arrayBuffer());
  const read = unzip(all);
  expect(Object.keys(read)).toEqual(files.map(({ name }) => name));
  for (const { name, content } of files) expect(read[name]!.equals(content)).toBe(true);
  // The moment, as MS-DOS wrote it.
  expect(all.readUInt16LE(10).toString(2)).toBe("1001010110101111");
  expect(all.readUInt16LE(12).toString(2)).toBe("101111001101110");
});

test.each([
  ["One space puzzle", "pictures/7 One space puzzle.webp"],
  ["", "pictures/7.webp"],
  ['../../AC\\DC: "Live"?\n<2>', "pictures/7 .. .. AC DC Live 2.webp"],
  ["Socks...", "pictures/7 Socks.webp"],
  ["🎁".repeat(100), `pictures/7 ${"🎁".repeat(60)}.webp`],
])("the file of the picture of %j has a name that every system allows", (title, name) => {
  expect(pictureName(7, title)).toBe(name);
});
