import { type Theme, THEMES } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { Present } from "../ui/Parcel.tsx";
import { Themed } from "../ui/Themed.tsx";

const names: Record<Theme, () => string> = {
  calm: m.theme_calm,
  warm: m.theme_warm,
  bright: m.theme_bright,
};

export function ThemeField(props: { value: Theme; onChange: (theme: Theme) => void }) {
  return (
    <fieldset>
      <legend className="font-bold">{m.theme()}</legend>
      <p className="text-muted">{m.theme_hint()}</p>
      <div className="mt-1.5 grid grid-cols-3 gap-3 max-[26rem]:gap-2">
        {THEMES.map((theme) => (
          <Themed key={theme} theme={theme}>
            <label className="block cursor-pointer overflow-hidden rounded-md bg-surface text-ink shadow-sheet hover:ring-2 hover:ring-accent has-checked:ring-4 has-checked:ring-accent">
              <Present className="h-28" />
              {/* On a narrow phone, no name has room beside the button. */}
              <span className="flex items-center gap-2 p-3 font-bold wrap-anywhere max-[26rem]:flex-col max-[26rem]:items-start max-[26rem]:gap-1 max-[26rem]:p-2 max-[26rem]:text-sm">
                <input
                  type="radio"
                  name="theme"
                  checked={props.value === theme}
                  onChange={() => props.onChange(theme)}
                  className="size-5 shrink-0 accent-accent"
                />
                {names[theme]()}
              </span>
            </label>
          </Themed>
        ))}
      </div>
    </fieldset>
  );
}
