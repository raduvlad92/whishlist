import type { Language } from "../../shared/languages.ts";
import {
  baseLocale,
  extractLocaleFromNavigator,
  getLocale,
  overwriteGetLocale,
  toLocale,
} from "../paraglide/runtime.js";

/** Someone's own choice stays in this browser. What a link suggests is only for this tab. */
const CHOSEN = { key: "language", storage: () => localStorage };
const SUGGESTED = { key: "link-language", storage: () => sessionStorage };
type Place = typeof CHOSEN;

/** A browser that blocks storage has a language for as long as the page is open. */
function recall({ key, storage }: Place): Language | undefined {
  try {
    return toLocale(storage().getItem(key));
  } catch {
    return undefined;
  }
}
function keep({ key, storage }: Place, language: Language | null) {
  try {
    if (language === null) storage().removeItem(key);
    else storage().setItem(key, language);
  } catch {}
}

let chosen = recall(CHOSEN);
let suggested = recall(SUGGESTED);
const preferred = extractLocaleFromNavigator() ?? baseLocale;
overwriteGetLocale(() => chosen ?? suggested ?? preferred);

let redraw = () => {};
/**
 * Draws the whole page, now and whenever the language changes. Drawing it again from the top keeps
 * everything that someone has typed, which loading the page again would not.
 */
export function drawInLanguage(draw: () => void) {
  redraw = () => {
    document.documentElement.lang = getLocale();
    draw();
  };
  redraw();
}

export function chooseLanguage(language: Language) {
  chosen = language;
  keep(CHOSEN, language);
  redraw();
}

/** Null if the link has no language of its own. */
export function suggestLanguage(language: Language | null) {
  if (language === (suggested ?? null)) return;
  suggested = language ?? undefined;
  keep(SUGGESTED, language);
  redraw();
}

/** In their own language, for people who cannot read the current one. */
export const languageNames: Record<Language, string> = {
  en: "English",
  de: "Deutsch",
  it: "Italiano",
  ro: "Română",
};
