import { createContext, type ReactNode, use, useLayoutEffect, useMemo, useState } from "react";
import { useMatch } from "react-router";
import { DEFAULT_THEME, type Theme } from "../../shared/themes.ts";
import { dress } from "../ui/dress.ts";
import { ThemeContext } from "../ui/Themed.tsx";

type Looks = {
  remember: (listId: string, theme: Theme) => void;
  tryOut: (theme: Theme | null) => void;
};
const LookContext = createContext<Looks>({ remember: () => {}, tryOut: () => {} });
const useListId = () => useMatch("/lists/:listId/*")?.params.listId;

/** Every page about a list looks like that list, so nobody wonders which one they are changing. */
export function Look({ children }: { children: ReactNode }) {
  const listId = useListId();
  // Remembered, so that moving between the pages of a list does not flash.
  const [looks, setLooks] = useState<Record<string, Theme>>({});
  const [tried, setTried] = useState<Theme | null>(null);
  const theme = tried ?? looks[listId ?? ""] ?? DEFAULT_THEME;
  useLayoutEffect(() => dress(theme, "canvas"), [theme]);
  const context = useMemo<Looks>(
    () => ({
      remember: (id, look) => setLooks((known) => ({ ...known, [id]: look })),
      tryOut: setTried,
    }),
    [],
  );
  return (
    <LookContext value={context}>
      <ThemeContext value={theme}>{children}</ThemeContext>
    </LookContext>
  );
}

/** What the list in the address looks like, as soon as that is known. */
export function useLook(theme: Theme | undefined) {
  const { remember } = use(LookContext);
  const listId = useListId();
  useLayoutEffect(() => {
    if (listId && theme) remember(listId, theme);
  }, [listId, theme, remember]);
}

/** Shows a look that is not saved yet, for as long as the form is open. */
export function useTriedLook(theme: Theme) {
  const { tryOut } = use(LookContext);
  useLayoutEffect(() => {
    tryOut(theme);
    return () => tryOut(null);
  }, [theme, tryOut]);
}
