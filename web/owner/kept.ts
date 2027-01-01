import { useEffect, useState } from "react";

/** What was typed into each form and not saved yet. Lasts until a reload. */
const kept = new Map<string, unknown>();

/**
 * The state of a form that survives leaving the page, by whatever link or button that happens. It
 * ends when the form is saved, or when the organiser gives it up.
 */
export function useKept<T>(form: string, initial: () => T) {
  const [value, setValue] = useState(() => (kept.get(form) as T | undefined) ?? initial());
  /** Whether it was already there when the page opened. */
  const [wasKept, setWasKept] = useState(() => kept.has(form));
  const [isChanged, setIsChanged] = useState(wasKept);

  // Only closing the tab or reloading it still loses something.
  useEffect(() => {
    if (!isChanged) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [isChanged]);

  const forget = () => {
    kept.delete(form);
    setIsChanged(false);
  };
  const change = (changed: T) => {
    kept.set(form, changed);
    setValue(changed);
    setIsChanged(true);
  };
  return {
    value,
    wasKept,
    change,
    /** For an answer that arrives while someone goes on typing. */
    amend: (how: (latest: T) => T) => {
      const latest = (kept.get(form) as T | undefined) ?? value;
      const amended = how(latest);
      if (amended !== latest) change(amended);
    },
    /** After saving, or on the way out through Cancel. */
    forget,
    /** Starts again from what is saved. */
    restart: () => {
      forget();
      setValue(initial());
      setWasKept(false);
    },
  };
}

/** For a change that was made elsewhere and that the form does not have to warn about. */
export function amendKept<T>(form: string, amend: (value: T) => T): void {
  if (kept.has(form)) kept.set(form, amend(kept.get(form) as T));
}

/** The next person to sign in here must not find what this one typed. */
export const forgetForms = () => kept.clear();
