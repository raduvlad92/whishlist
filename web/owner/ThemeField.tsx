import { type Theme, THEMES } from "../../shared/themes.ts";
import { m } from "../paraglide/messages.js";
import { Cover } from "../ui/Cover.tsx";

const names: Record<Theme, () => string> = {
  calm: m.theme_calm,
  warm: m.theme_warm,
  bright: m.theme_bright,
};

export function ThemeField(props: { value: Theme; onChange: (theme: Theme) => void }) {
  return (
    <fieldset>
      <legend className="font-semibold">{m.theme()}</legend>
      <p className="text-sm text-muted">{m.theme_hint()}</p>
      <div className="mt-1 grid gap-2 sm:grid-cols-3">
        {THEMES.map((theme) => (
          <label
            key={theme}
            data-theme={theme}
            className="grid gap-2 rounded-xl border border-muted bg-canvas p-3 text-ink has-checked:border-accent has-checked:ring-2 has-checked:ring-accent"
          >
            <span className="flex items-center gap-3 font-semibold">
              <input
                type="radio"
                name="theme"
                checked={props.value === theme}
                onChange={() => props.onChange(theme)}
                className="size-5 accent-accent"
              />
              {names[theme]()}
            </span>
            <Cover theme={theme} className="h-16" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
