import { type ReactNode, useId, useState } from "react";
import { matches } from "../../shared/browse.ts";
import type { GuestWish, ListView, RecipientWish } from "../../shared/contracts.ts";
import type { Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { arrange, wholeList } from "../ui/arrange.ts";
import type { Beside } from "../ui/Card.tsx";
import { PriceSource } from "../ui/Options.tsx";
import { Toggle, Tools } from "./Tools.tsx";

type Wish = GuestWish | RecipientWish;
type Place = {
  /** The guest is not interested in anything that costs more. */
  upTo: Price | null;
  /** Somebody already had it when the page opened. */
  isSettled: boolean;
  /** What is on the same line, if there is room for two. */
  beside?: Beside | undefined;
};
type Props = {
  list: ListView;
  /** What this guest chose from the same list, but can't find on this link any more. */
  gifts: ReactNode[];
  children: (wish: Wish, place: Place) => ReactNode;
};
const statusOf = (wish: Wish) => ("status" in wish ? wish.status : null);
const idsOf = (wishes: Wish[], status: GuestWish["status"]) =>
  wishes.filter((wish) => statusOf(wish) === status).map(({ id }) => id);

/** Side by side as soon as two gifts have enough room each. Both end at the same height. */
const GRID = "mt-4 grid gap-4 xl:grid-cols-2";
/** What others have needs no more than its name. */
const PARCELS = "mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

/**
 * The ideas on a link: what this guest already has, what they can choose, and what others have.
 *
 * Where an idea belongs is decided when the page opens. A gift that is taken later stays where it
 * is, so that nothing jumps away while someone is reading it or has just tried to choose it.
 */
export function Ideas({ list, gifts, children }: Props) {
  const isGiver = list.role === "guest";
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
  const { ideas, isUseful, upTo } = arranged;
  const isCovered = (wish: Wish) => statusOf(wish) === "covered";
  const isShown = (wish: Wish) =>
    arranged.shown.has(wish) && !(isUseful && isCovered(wish) && hidden?.includes(wish.id));
  const isSettled = (wish: Wish) => isCovered(wish) && atFirst.covered.includes(wish.id);
  const open = ideas.filter((wish) => !isSettled(wish));
  const settled = ideas.filter(isSettled);
  const count = ideas.filter(isShown).length;
  const text = view.text.trim();

  const besides = (wish: Wish, line: Wish[]): Beside | undefined => {
    const place = line.indexOf(wish);
    const other = line[place % 2 === 0 ? place + 1 : place - 1];
    return other && { hasPicture: Boolean(other.picture), isLong: other.options.length > 1 };
  };
  // Hidden and not left out, because a card may still be waiting for an answer.
  const cards = (some: Wish[]) => {
    const visible = some.filter(isShown);
    return some.map((wish) => (
      <div key={wish.id} hidden={!isShown(wish)}>
        {children(wish, {
          upTo,
          isSettled: isSettled(wish),
          beside: besides(wish, visible),
        })}
      </div>
    ));
  };
  const hasCovered = wishes.some(isCovered);

  if (wishes.length === 0 && gifts.length === 0) {
    return <p className="text-lg">{m.nothing_to_show()}</p>;
  }
  return (
    <div className="grid gap-9">
      {mine.length + gifts.length > 0 && (
        <Section title={m.your_gifts()}>
          <div className={GRID}>
            {gifts}
            {mine.map((wish) => (
              <div key={wish.id}>{children(wish, { upTo: null, isSettled: false })}</div>
            ))}
          </div>
        </Section>
      )}
      {others.length > 0 && (
        <Section
          title={isGiver ? m.choose_a_gift() : m.ideas()}
          hidden={open.length === 0}
          // Beside what it is about, so that nobody takes it for one of the prices.
          aside={
            isUseful &&
            isGiver &&
            (hasCovered || hidden) && (
              <Toggle
                isOn={hidden !== null}
                onChange={(isOn) => setHidden(isOn ? idsOf(wishes, "covered") : null)}
              >
                {m.only_free()}
              </Toggle>
            )
          }
        >
          {isGiver && <p className="mt-0.5 max-w-2xl text-muted">{m.choose_hint()}</p>}
          <Tools
            view={view}
            arranged={arranged}
            isGiver={isGiver}
            onlyFree={hidden !== null}
            count={count}
            isHiddenByFilters={
              count === 0 &&
              text !== "" &&
              others.some((wish) => matches(wish, { text, tag: null, upTo: null }))
            }
            onChange={setView}
            onShowCovered={() => setHidden(null)}
          />
          <div className={GRID}>{cards(open)}</div>
        </Section>
      )}
      {settled.length > 0 && (
        <Section title={m.already_covered()} hidden={!settled.some(isShown)}>
          {isGiver && gifts.length === 0 && !wishes.some((wish) => statusOf(wish) === "mine") && (
            <p className="mt-0.5 max-w-2xl text-muted">{m.chose_elsewhere()}</p>
          )}
          <div className={PARCELS}>{cards(settled)}</div>
        </Section>
      )}
      {isGiver && <PriceSource wishes={open} />}
    </div>
  );
}

type SectionProps = { title: string; hidden?: boolean; aside?: ReactNode; children: ReactNode };

function Section(props: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} hidden={props.hidden}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id={id} className="text-2xl font-extrabold max-[22rem]:text-xl">
          {props.title}
        </h2>
        {props.aside}
      </div>
      {props.children}
    </section>
  );
}
