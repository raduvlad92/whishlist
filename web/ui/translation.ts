import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Language } from "../../shared/languages.ts";
import { type Next, type Reader, readerOf, type Translated } from "../../shared/translations.ts";

/** Somebody wants to read what was really written. On every page, until they load one again. */
let showsOriginals = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useShowsOriginals = () => useSyncExternalStore(subscribe, () => showsOriginals);
export function showOriginals(wanted: boolean) {
  showsOriginals = wanted;
  for (const listener of listeners) listener();
}

const asItIs: Reader = (text) => text;

/** Turns a text into the one that this reader sees. */
export function useReader(texts: Translated[] | undefined): Reader {
  const isOriginal = useShowsOriginals();
  return useMemo(() => (texts && !isOriginal ? readerOf(texts) : asItIs), [texts, isOriginal]);
}

/** How long somebody else may take for what we wait for. */
const PAUSE_MS = 4_000;
/** Then it will not work any more while this page is open. */
const ROUNDS = 15;

type Missing = { language: Language; missing: number };

/**
 * Has the ideas translated that are not in this language so far. Returns whether that is going on.
 * Starts again whenever something else is missing.
 */
export function useTranslating(
  translation: Missing | null | undefined,
  /** Null if that did not work. */
  ask: (language: Language) => Promise<Next | null>,
  /** There may be something new to show. Returns whether it is shown now. */
  onNews?: () => Promise<boolean>,
): boolean {
  const [isAsking, setIsAsking] = useState(false);
  const language = translation && translation.missing > 0 ? translation.language : null;
  const missing = translation?.missing;
  useEffect(() => {
    if (!language) return;
    let hasLeft = false;
    void (async () => {
      setIsAsking(true);
      for (let round = 0; round < ROUNDS; round++) {
        const next = await ask(language);
        if (hasLeft || !next) break;
        const isShown = onNews ? await onNews() : true;
        if (hasLeft || (isShown && next === "nothing")) break;
        if (!isShown || next === "wait") {
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
        }
        if (hasLeft) break;
      }
      if (!hasLeft) setIsAsking(false);
    })();
    return () => {
      hasLeft = true;
    };
  }, [language, missing, ask, onNews]);
  return isAsking && language !== null;
}
