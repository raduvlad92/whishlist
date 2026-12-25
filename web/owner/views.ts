import { useState } from "react";
import type { View } from "../ui/arrange.ts";

/** What was searched for on each page. Lasts until a reload, so that editing an idea returns to it. */
const views = new Map<string, View>();

export function useView<T extends View>(page: string, initial: T): [T, (view: T) => void] {
  const [view, setView] = useState(() => (views.get(page) as T | undefined) ?? initial);
  const change = (changed: T) => {
    views.set(page, changed);
    setView(changed);
  };
  return [view, change];
}

/** After adding something, because a filter could hide exactly that. */
export const forgetView = (page: string) => views.delete(page);

/** The next person to sign in here must not see what this one searched for. */
export const forgetAllViews = () => views.clear();
