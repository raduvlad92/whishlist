import { DEFAULT_THEME, type Theme, THEMES } from "../../shared/themes.ts";

const KEY = "last-list";

type LastList = { publicId: string; theme: Theme };

/** The list this tab came from, so that "My gifts" can lead back to it and look like it. */
export function rememberList(list: LastList) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // The browser's own Back button does the same.
  }
}

export function lastList(): LastList | null {
  try {
    const { publicId, theme } = JSON.parse(sessionStorage.getItem(KEY) ?? "null") ?? {};
    if (typeof publicId !== "string") return null;
    return { publicId, theme: THEMES.find((known) => known === theme) ?? DEFAULT_THEME };
  } catch {
    return null;
  }
}
