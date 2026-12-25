import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { DEFAULT_THEME, THEMES } from "../../shared/themes.ts";

const css = readFileSync(new URL("../../web/styles.css", import.meta.url), "utf8");

function coloursIn(selector: string) {
  const block = css.split(`${selector} {`)[1]?.split("}")[0];
  if (block === undefined) throw new Error(`No ${selector} in styles.css`);
  const found = block.matchAll(/--color-([\w-]+): #([0-9a-f]{6});/g);
  return Object.fromEntries([...found].map(([, name, hex]) => [name!, hex!]));
}

const base = coloursIn("@theme");
const own = (theme: string) => coloursIn(`[data-theme="${theme}"]`);
const coloursOf = (theme: string): Record<string, string> => ({ ...base, ...own(theme) });

/** WCAG 2.2: relative luminance. */
function luminance(hex: string) {
  const [r, g, b] = [0, 2, 4].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
}

/** The pairs of colours that are too close to each other. */
function tooClose(theme: string, fronts: string[], backs: string[], least: number) {
  const colours = coloursOf(theme);
  return fronts.flatMap((front) =>
    backs
      .filter((back) => contrast(colours[front]!, colours[back]!) < least)
      .map((back) => `${front} on ${back}`),
  );
}

test("contrast is measured the way WCAG does", () => {
  expect(contrast("ffffff", "000000")).toBeCloseTo(21);
  expect(contrast("767676", "ffffff")).toBeCloseTo(4.54, 2);
});

test("the first theme looks the same on the page of another one", () => {
  expect(coloursOf(DEFAULT_THEME)).toEqual(base);
  // Whatever any theme changes has to be changed back.
  for (const theme of THEMES) expect(Object.keys(own(theme))).toEqual(Object.keys(own("calm")));
});

test.each(THEMES)("everything can be read in the %s theme", (theme) => {
  const backgrounds = ["canvas", "surface", "mine", "tint"];
  const texts = ["ink", "muted", "accent", "accent-strong", "danger"];
  expect(tooClose(theme, texts, backgrounds, 4.5)).toEqual([]);
  expect(tooClose(theme, ["on-accent"], ["accent", "accent-strong"], 4.5)).toEqual([]);
  // A price.
  expect(tooClose(theme, ["ink"], ["tag"], 4.5)).toEqual([]);
  // Edges of fields and buttons, and the ring around whatever has the focus.
  expect(tooClose(theme, ["edge", "accent", "danger"], backgrounds, 3)).toEqual([]);
  // The ribbon has to stand out from the paper, because it carries a meaning.
  expect(tooClose(theme, ["ribbon"], ["paper"], 3)).toEqual([]);
});
