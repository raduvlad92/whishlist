import { type ComponentProps, createContext, useContext } from "react";
import { DEFAULT_THEME, type Theme } from "../../shared/themes.ts";

export const ThemeContext = createContext<Theme>(DEFAULT_THEME);
/** The theme that surrounds a component. Colours come from CSS, but what is printed does not. */
export const useTheme = () => useContext(ThemeContext);

/** Part of a page that looks like the list it is about. */
export function Themed({ theme, ...props }: ComponentProps<"div"> & { theme: Theme }) {
  return (
    <ThemeContext value={theme}>
      <div data-theme={theme} {...props} />
    </ThemeContext>
  );
}
