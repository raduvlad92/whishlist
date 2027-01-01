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

/** What they chose themselves, if they did. web/guest/early.js looks for it as well. */
export const ownLanguage = (): Language | undefined => chosen;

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

/**
 * The current language the way this browser's owner writes it, for dates and amounts. English is
 * read all over Europe, so without a country it gets European dates.
 */
export function regionalLocale(): string {
  const language = getLocale();
  const isOurs = new RegExp(`^${language}(-[a-z0-9]{2,8})+$`, "i");
  const fallback = language === "en" ? "en-GB" : language;
  return navigator.languages.find((tag) => isOurs.test(tag)) ?? fallback;
}

/** In their own language, for people who cannot read the current one. */
export const languageNames: Record<Language, string> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  it: "Italiano",
  nl: "Nederlands",
  ro: "Română",
};
