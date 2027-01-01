import type { Theme } from "../../shared/themes.ts";

/**
 * Colours the whole page, whose background reaches beyond everything that React draws. On a phone,
 * the bar of the browser goes along with what is right below it.
 */
export function dress(theme: Theme, top: "canvas" | "paper") {
  const page = document.documentElement;
  page.dataset.theme = theme;
  const colour = getComputedStyle(page).getPropertyValue(`--color-${top}`);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colour);
}
