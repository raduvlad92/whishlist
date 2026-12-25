import type { Currency } from "../../shared/money.ts";
import { getLocale } from "../paraglide/runtime.js";

/** A first guess that the organiser can change. */
export function likelyCurrency(): Currency {
  // English is spoken with many currencies, so the browser has to say where.
  const language = getLocale() === "en" ? navigator.language.toLowerCase() : getLocale();
  if (language.startsWith("ro")) return "RON";
  if (language === "en-gb") return "GBP";
  return language === "en-us" ? "USD" : "EUR";
}
