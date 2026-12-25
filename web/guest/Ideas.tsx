import { type ReactNode, useState } from "react";
import type { GuestWish, ListView, RecipientWish } from "../../shared/contracts.ts";
import type { Sort } from "../../shared/browse.ts";
import { m } from "../paraglide/messages.js";
import { arrange, Finder, wholeList } from "../ui/Finder.tsx";

const SORTS: Sort[] = ["list", "wanted", "price"];

type Wish = GuestWish | RecipientWish;
type Props = { list: ListView; children: (wish: Wish) => ReactNode };
const isCovered = (wish: Wish) => "status" in wish && wish.status === "covered";

/** The ideas on a link, with a way to find the right one among many. */
export function Ideas({ list, children }: Props) {
  const [view, setView] = useState(wholeList);
  /**
   * IDs of what was covered when the guest asked to hide it. A gift that is taken later stays, so
   * that nothing disappears while someone is reading it or has just tried to choose it.
   */
  const [hidden, setHidden] = useState<string[] | null>(null);
  const wishes: Wish[] = list.wishes;
  const arranged = arrange(wishes, view);
  const { ideas, isUseful } = arranged;
  const isShown = (wish: Wish) =>
    arranged.shown.has(wish) && !(isUseful && isCovered(wish) && hidden?.includes(wish.id));
  return (
    <>
      <Finder
        view={view}
        arranged={arranged}
        count={ideas.filter(isShown).length}
        isFiltered={arranged.isFiltered || (isUseful && hidden !== null)}
        sorts={SORTS}
        onChange={setView}
        onShowAll={() => {
          setView({ ...wholeList, sort: view.sort, currency: view.currency });
          setHidden(null);
        }}
      >
        {list.role === "guest" && (
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input
              type="checkbox"
              className="size-5 accent-accent"
              checked={hidden !== null}
              onChange={() =>
                setHidden(hidden ? null : wishes.filter(isCovered).map(({ id }) => id))
              }
            />
            {m.only_free()}
          </label>
        )}
      </Finder>
      <div className="mt-6 grid gap-4">
        {/* Hidden and not left out, because a card may still be waiting for an answer. */}
        {ideas.map((wish) => (
          <div key={wish.id} hidden={!isShown(wish)}>
            {children(wish)}
          </div>
        ))}
      </div>
    </>
  );
}
