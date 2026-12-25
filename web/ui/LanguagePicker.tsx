import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Icon } from "./Icon.tsx";
import { chooseLanguage, languageNames } from "./language.ts";

export function LanguagePicker() {
  return (
    <div className="relative inline-flex items-center rounded-md bg-surface text-accent shadow-sheet">
      <Icon name="globe" className="pointer-events-none absolute left-2.5 size-5" />
      <select
        aria-label={m.language()}
        value={getLocale()}
        onChange={(event) => chooseLanguage(event.target.value as Language)}
        className="min-h-11 cursor-pointer appearance-none rounded-md bg-transparent pr-8 pl-9 font-bold"
      >
        {LANGUAGES.map((language) => (
          <option key={language} value={language} lang={language}>
            {languageNames[language]}
          </option>
        ))}
      </select>
      <Icon name="down" className="pointer-events-none absolute right-2.5 size-4" />
    </div>
  );
}
