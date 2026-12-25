import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { chooseLanguage, languageNames } from "./language.ts";

export function LanguagePicker() {
  return (
    <div className="relative inline-flex items-center text-accent">
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="pointer-events-none absolute left-2 size-5 fill-none stroke-current stroke-2"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18" />
      </svg>
      <select
        aria-label={m.language()}
        value={getLocale()}
        onChange={(event) => chooseLanguage(event.target.value as Language)}
        className="min-h-11 rounded-full bg-transparent pr-2 pl-9 font-semibold"
      >
        {LANGUAGES.map((language) => (
          <option key={language} value={language} lang={language}>
            {languageNames[language]}
          </option>
        ))}
      </select>
    </div>
  );
}
