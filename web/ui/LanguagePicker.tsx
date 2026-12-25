import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Icon } from "./Icon.tsx";
import { chooseLanguage, languageNames } from "./language.ts";

/** `isShort` shows only the code of the current language, where little room is left. */
export function LanguagePicker({ isShort = false }: { isShort?: boolean }) {
  return (
    <div className="relative inline-flex items-center rounded-md bg-surface text-accent shadow-sheet">
      <Icon name="globe" className="pointer-events-none absolute left-2.5 size-5" />
      {isShort && (
        <span aria-hidden className="pointer-events-none absolute left-9 font-bold uppercase">
          {getLocale()}
        </span>
      )}
      <select
        aria-label={m.language()}
        value={getLocale()}
        onChange={(event) => chooseLanguage(event.target.value as Language)}
        className={`min-h-11 cursor-pointer appearance-none rounded-md bg-transparent pl-9 font-bold ${isShort ? "w-18 text-transparent" : "pr-8"}`}
      >
        {LANGUAGES.map((language) => (
          <option key={language} value={language} lang={language} className="bg-surface text-ink">
            {languageNames[language]}
          </option>
        ))}
      </select>
      {!isShort && (
        <Icon name="down" className="pointer-events-none absolute right-2.5 size-4" />
      )}
    </div>
  );
}
