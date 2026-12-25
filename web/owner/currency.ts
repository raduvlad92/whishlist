import type { Currency } from "../../shared/money.ts";
import { regionalLocale } from "../ui/language.ts";

/** A first guess that the organiser can change. Where they are says more than what they speak. */
export function likelyCurrency(): Currency {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone === "Europe/Bucharest") return "RON";
  if (zone === "Europe/London") return "GBP";
  if (zone.startsWith("Europe/")) return "EUR";
  const locale = regionalLocale().toLowerCase();
  if (locale.startsWith("ro")) return "RON";
  return locale === "en-us" ? "USD" : "EUR";
}
