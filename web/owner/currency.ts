import type { Currency } from "../../shared/money.ts";

/** A first guess that the organiser can change. */
export function likelyCurrency(): Currency {
  const language = navigator.language.toLowerCase();
  if (language.startsWith("ro")) return "RON";
  if (language === "en-gb") return "GBP";
  return language === "en-us" ? "USD" : "EUR";
}
