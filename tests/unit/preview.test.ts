import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { addPreview } from "../../worker/preview.ts";

const file = (name: string) => readFileSync(name, "utf8");
const guest = file("guest.html");
const at = (search: string) => addPreview(guest, `https://wishlist.example/g/some-list${search}`);
/** What a chat reads. */
const tags = (page: string) =>
  Object.fromEntries(
    [...page.matchAll(/<meta\s+(?:property|name)="([^"]+)"\s+content="([^"]*)"/g)].map(
      ([, name, content]) => [name, content],
    ),
  );

test.each([
  ["", "en", "A list of gift ideas", "Open it to see"],
  ["?l=de", "de", "Eine Liste mit Geschenkideen", "Öffne sie"],
  ["?l=es", "es", "Una lista de ideas de regalo", "Ábrela"],
  ["?l=fr", "fr", "Une liste d’idées cadeaux", "Ouvre-la"],
  ["?l=it", "it", "Una lista di idee regalo", "Aprila"],
  ["?l=nl", "nl", "Een lijst met cadeau-ideeën", "Open"],
  ["?l=ro", "ro", "O listă cu idei de cadouri", "Deschide-o"],
])("the preview of a link with %j is in the right language", (search, language, title, start) => {
  const page = at(search);
  const text = expect.stringMatching(new RegExp(`^${start}`));
  expect(page).toContain(`<html lang="${language}">`);
  expect(page).toContain(`<title>${title}</title>`);
  expect(tags(page)).toMatchObject({
    description: text,
    "og:title": title,
    "og:description": text,
    "og:image": "https://wishlist.example/preview.png",
  });
  if (language !== "en") expect(page).not.toMatch(/gift ideas|You don/);
});

test("nothing else from the address gets into the page", () => {
  for (const search of ["?l=xx", "?l=%22%3E%3Cscript%3E", "?l=de-AT", "?l=", "?name=Leo"]) {
    expect(at(search)).toBe(at(""));
  }
  expect(addPreview(guest, "https://wishlist.example/g/another-list")).toBe(at(""));
});

test("the picture has the size that both pages promise", () => {
  const picture = readFileSync("public/preview.png");
  const [width, height] = [picture.readUInt32BE(16), picture.readUInt32BE(20)];
  for (const page of [guest, file("index.html")]) {
    expect(tags(page)).toMatchObject({
      "og:image": "/preview.png",
      "og:image:width": String(width),
      "og:image:height": String(height),
    });
  }
  // WhatsApp leaves out larger ones.
  expect(picture.length).toBeLessThan(300_000);
});
