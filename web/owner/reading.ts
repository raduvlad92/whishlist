import { useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api.js";
import type { OwnTranslationRequest } from "../../shared/contracts.ts";
import type { Language } from "../../shared/languages.ts";
import {
  ideaIn,
  type Next,
  type Reader,
  type Translated,
  type Translation,
} from "../../shared/translations.ts";
import { getLocale } from "../paraglide/runtime.js";
import { useReader, useTranslating } from "../ui/translation.ts";
import { useToken } from "./auth.tsx";
import type { OwnList } from "./ListPage.tsx";
import type { PrivateIdea } from "./privateIdea.ts";

/**
 * Ideas the way this organiser reads them, for every page that only shows them. Forms have the
 * originals, because those are what gets saved.
 */

type Reading = {
  /** What is different from what was written. */
  translated: Translated[];
  read: Reader;
};

/** A list with its ideas in the language of whoever looks at it. */
export type ReadList = OwnList & Pick<Reading, "translated">;

/** Undefined while it loads, and null if the list is not there. */
export function useReadList(listId: string): ReadList | null | undefined {
  const list = useQuery(api.owner.lists.get, { listId });
  const reading = useListReading(listId);
  return useMemo(() => {
    if (!list) return list;
    if (!reading) return undefined;
    const { translated, read } = reading;
    return { ...list, wishes: list.wishes.map((wish) => ideaIn(read, wish)), translated };
  }, [list, reading]);
}

/** For a page that needs the originals as well. */
export function useListReading(listId: string): Reading | undefined {
  const language = getLocale();
  return useReading(useQuery(api.owner.translations.forList, { listId, language }), listId);
}

/** For private ideas. */
export function usePrivateReading(): Reading | undefined {
  const language = getLocale();
  return useReading(useQuery(api.owner.translations.forPrivateIdeas, { language }), null);
}

export const privateIdeaIn = (read: Reader, idea: PrivateIdea): PrivateIdea => ({
  ...idea,
  title: read(idea.title),
  details: read(idea.details),
  note: idea.note && read(idea.note),
});

function useReading(
  answer: Translation | null | undefined,
  listId: string | null,
): Reading | undefined {
  // Another language takes a moment. Until then the page stays, and what is typed there.
  const [latest, setLatest] = useState(answer);
  if (answer !== undefined && answer !== latest) setLatest(answer);
  const translation = answer === undefined ? latest : answer;

  const getToken = useToken();
  const newest = useRef(getToken);
  useEffect(() => void (newest.current = getToken));
  const ask = useCallback(
    async (language: Language) => askFor({ listId, language }, await newest.current()),
    [listId],
  );
  // What comes of it arrives by itself.
  useTranslating(translation, ask);

  const texts = translation?.texts;
  const read = useReader(texts);
  return useMemo(
    () => (translation === undefined ? undefined : { translated: texts ?? [], read }),
    [translation, texts, read],
  );
}

/** Has the ideas translated that are not in this language so far. */
async function askFor(request: OwnTranslationRequest, token: string | null): Promise<Next | null> {
  try {
    const response = await fetch("/api/translations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Wishlist": "1",
      },
      body: JSON.stringify(request),
    });
    return response.ok ? ((await response.json()) as { next: Next }).next : null;
  } catch {
    return null;
  }
}
