import { type ReactNode, useId, useState } from "react";
import type { GuestWish, ListView, RecipientWish } from "../../shared/contracts.ts";
import type { Sort } from "../../shared/browse.ts";
import { m } from "../paraglide/messages.js";
import { arrange, Finder, wholeList } from "../ui/Finder.tsx";
import { PriceSource } from "../ui/Options.tsx";

const SORTS: Sort[] = ["list", "wanted", "price"];

type Wish = GuestWish | RecipientWish;
type Props = {
  list: ListView;
  /** What this guest chose from the same list, but can't find on this link any more. */
  gifts: ReactNode[];
  children: (wish: Wish) => ReactNode;
};
const statusOf = (wish: Wish) => ("status" in wish ? wish.status : null);
const idsOf = (wishes: Wish[], status: GuestWish["status"]) =>
  wishes.filter((wish) => statusOf(wish) === status).map(({ id }) => id);

/**
 * The ideas on a link: what this guest already has, what they can choose, and what others have.
 *
 * Where an idea belongs is decided when the page opens. A gift that is taken later stays where it
 * is, so that nothing jumps away while someone is reading it or has just tried to choose it.
 */
export function Ideas({ list, gifts, children }: Props) {
  const wishes: Wish[] = list.wishes;
  const [atFirst] = useState(() => ({
    mine: idsOf(wishes, "mine"),
    covered: idsOf(wishes, "covered"),
  }));
  const [view, setView] = useState(wholeList);
  /** IDs of what was covered when the guest asked to hide it. */
  const [hidden, setHidden] = useState<string[] | null>(null);

  const mine = wishes.filter(({ id }) => atFirst.mine.includes(id));
  const others = wishes.filter((wish) => !mine.includes(wish));
  const arranged = arrange(others, view);
  const { ideas, isUseful } = arranged;
  const isCovered = (wish: Wish) => statusOf(wish) === "covered";
  const isShown = (wish: Wish) =>
    arranged.shown.has(wish) && !(isUseful && isCovered(wish) && hidden?.includes(wish.id));
  const isSettled = (wish: Wish) => isCovered(wish) && atFirst.covered.includes(wish.id);
  const open = ideas.filter((wish) => !isSettled(wish));
  const settled = ideas.filter(isSettled);

  // Hidden and not left out, because a card may still be waiting for an answer.
  const cards = (some: Wish[]) =>
    some.map((wish) => (
      <div key={wish.id} hidden={!isShown(wish)}>
        {children(wish)}
      </div>
    ));

  if (wishes.length === 0 && gifts.length === 0) {
    return <p className="text-lg">{m.nothing_to_show()}</p>;
  }
  return (
    <div className="grid gap-10">
      {mine.length + gifts.length > 0 && (
        <Section title={m.your_gifts()}>
          <div className="mt-4 grid gap-4">
            {gifts}
            {mine.map((wish) => (
              <div key={wish.id}>{children(wish)}</div>
            ))}
          </div>
        </Section>
      )}
      {others.length > 0 && (
        <Section title={list.role === "guest" ? m.choose_a_gift() : m.ideas()} hidden={open.length === 0}>
          <PriceSource wishes={open} />
          <Finder
            view={view}
            arranged={arranged}
            count={ideas.filter(isShown).length}
            isFiltered={arranged.isFiltered || (isUseful && hidden !== null)}
            sorts={SORTS}
            hasBudgets
            onChange={setView}
            onShowAll={() => {
              setView({ ...wholeList, sort: view.sort, currency: view.currency });
              setHidden(null);
            }}
          >
            {list.role === "guest" && (
              <label className="flex min-h-12 items-center gap-3 font-bold">
                <input
                  type="checkbox"
                  className="size-5 accent-accent"
                  checked={hidden !== null}
                  onChange={() => setHidden(hidden ? null : idsOf(wishes, "covered"))}
                />
                {m.only_free()}
              </label>
            )}
          </Finder>
          <div className="mt-5 grid gap-4">{cards(open)}</div>
        </Section>
      )}
      {settled.length > 0 && (
        <Section title={m.already_covered()} hidden={!settled.some(isShown)}>
          <div className="mt-4 grid gap-3">{cards(settled)}</div>
        </Section>
      )}
    </div>
  );
}

function Section(props: { title: string; hidden?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} hidden={props.hidden}>
      <h2 id={id} className="text-2xl font-extrabold">
        {props.title}
      </h2>
      {props.children}
    </section>
  );
}
