import type { Translated } from "../../shared/translations.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { showOriginals, useShowsOriginals } from "./translation.ts";

type Props = { texts: Translated[] | undefined; className?: string };

/** A translation can be wrong, so whoever reads one is told, and can see what it was made from. */
export function TranslatedNotice({ texts = [], className = "" }: Props) {
  const isOriginal = useShowsOriginals();
  if (texts.length === 0) return null;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 text-muted ${className}`}>
      <Icon name="globe" className="-mr-1 size-5 shrink-0" />
      {!isOriginal && <p>{m.translated()}</p>}
      {/* Starts where the text does, also in a row of its own. */}
      <Button look="quiet" className="-ml-2" onClick={() => showOriginals(!isOriginal)}>
        {isOriginal ? m.show_translations() : m.show_originals()}
      </Button>
    </div>
  );
}

/**
 * Above the page, so that nothing moves for it, but never in the way of a finger or of what has the
 * focus, see styles.css. Only there once it takes long enough to wonder.
 */
export function TranslatingHint() {
  return (
    <p
      data-at-bottom
      className="animate-late pointer-events-none fixed bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-md bg-surface px-4 py-2.5 font-medium whitespace-nowrap shadow-sheet"
    >
      <Icon name="globe" className="size-5 text-accent" />
      {m.translating()}
    </p>
  );
}
