import { expect, test } from "vitest";
import { withoutMetadata } from "../../worker/webp.ts";
import { webpFile } from "../fixtures/files.ts";

const CANVAS = [0, 0, 0, 9, 0, 0, 9, 0, 0];

test("only the picture is left", () => {
  const file = webpFile([
    // Announces a colour profile, transparency, EXIF and XMP.
    ["VP8X", [0x3c, ...CANVAS]],
    ["ICCP", "profile"],
    ["ALPH", [1, 2, 3]],
    ["VP8 ", [4, 5, 6, 7, 8]],
    ["EXIF", "Copyright Maria Rossi"],
    ["XMP ", "<x>Maria Rossi</x>"],
    ["C2PA", "signed by a phone"],
  ]);
  expect(withoutMetadata(file)).toEqual(
    webpFile([
      ["VP8X", [0x10, ...CANVAS]],
      ["ALPH", [1, 2, 3]],
      ["VP8 ", [4, 5, 6, 7, 8]],
    ]),
  );
});

test("a file without anything else stays as it is", () => {
  for (const name of ["VP8 ", "VP8L"]) {
    const file = webpFile([[name, [1, 2, 3]]]);
    expect(withoutMetadata(file)).toEqual(file);
  }
});

test("whatever we don't understand is never passed on", () => {
  const good = webpFile([["VP8 ", [1, 2, 3, 4]]]);
  const damaged = [
    new Uint8Array(),
    new TextEncoder().encode("RIFF"),
    new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"),
    good.slice(0, -1),
    good.slice(0, -6),
    webpFile([]),
    webpFile([["EXIF", "Maria Rossi"]]),
    webpFile([["ANMF", [1, 2, 3, 4]]]),
  ];
  for (const file of damaged) expect(() => withoutMetadata(file)).toThrow("Not a WebP file");
});
