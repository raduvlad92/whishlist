import { type ReactNode, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { isAbove, matches } from "../../shared/browse.ts";
import type { GuestWish, ListView, RecipientWish } from "../../shared/contracts.ts";
import type { Price } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { arrange, wholeList } from "../ui/arrange.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { PriceSource } from "../ui/Options.tsx";
import { Tools } from "./Tools.tsx";

type Wish = GuestWish | RecipientWish;
type Place = {
  /** The guest is not interested in anything that costs more. */
  upTo: Price | null;
  /** Somebody already had it when the page opened. */
  isSettled: boolean;
  /** Some on the list have a picture, so there is a place for one. */
  isBesidePictures: boolean;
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
/** As high as two others, because that is what the options of one idea take. */
const LONG = "xl:row-span-2";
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
  const [isSearching, setIsSearching] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  const mine = wishes.filter(({ id }) => atFirst.mine.includes(id));
  const others = wishes.filter((wish) => !mine.includes(wish));
  const arranged = arrange(others, view);
  const { ideas, shown, budgets, upTo } = arranged;
  const isSettled = (wish: Wish) =>
    statusOf(wish) === "covered" && atFirst.covered.includes(wish.id);
  const isBesidePictures = wishes.some(({ picture }) => picture);
  const open = ideas.filter((wish) => !isSettled(wish));
  const settled = ideas.filter(isSettled);
  /** Without prices there is room for the field itself on every phone. */
  const isFieldHidden = !isSearching && isGiver && budgets.length > 0;

  const isLong = (wish: Wish) =>
    !isSettled(wish) && wish.options.filter((option) => !isAbove(option, upTo)).length > 2;
  // Hidden and not left out, because a card may still be waiting for an answer.
  const cards = (some: Wish[]) =>
    some.map((wish) => (
      <div key={wish.id} hidden={!shown.has(wish)} className={isLong(wish) ? LONG : ""}>
        {children(wish, { upTo, isSettled: isSettled(wish), isBesidePictures })}
      </div>
    ));

  if (wishes.length === 0 && gifts.length === 0) {
    return <p className="text-lg">{m.nothing_to_show()}</p>;
  }
  return (
    <div className="grid gap-9">
      {mine.length + gifts.length > 0 && (
        <Section title={m.my_gifts()}>
          <div className={GRID}>
            {gifts}
            {mine.map((wish) => (
              <div key={wish.id}>{children(wish, { upTo: null, isSettled: false, isBesidePictures })}</div>
            ))}
          </div>
        </Section>
      )}
      {others.length > 0 && (
        <Section
          title={isGiver ? m.choose_a_gift() : m.ideas()}
          hidden={open.length === 0}
          aside={
            arranged.isUseful &&
            isFieldHidden && (
              <Button
                look="quiet"
                className="-mr-2 sm:hidden"
                onClick={() => {
                  // Phones only bring up their keyboard while they still handle the press itself.
                  flushSync(() => setIsSearching(true));
                  search.current?.focus();
                }}
              >
                <Icon name="search" />
                <span className="max-[23rem]:sr-only">{m.search()}</span>
              </Button>
            )
          }
        >
          {isGiver && <p className="mt-0.5 max-w-2xl text-muted">{m.choose_hint()}</p>}
          <Tools
            view={view}
            arranged={arranged}
            isGiver={isGiver}
            search={search}
            isFieldHidden={isFieldHidden}
            isHiddenByPrice={
              shown.size === 0 &&
              upTo !== null &&
              others.some((wish) => matches(wish, { text: view.text.trim(), tag: null, upTo: null }))
            }
            onChange={setView}
          />
          <div className={GRID}>{cards(open)}</div>
        </Section>
      )}
      {settled.length > 0 && (
        <Section title={m.already_covered()} hidden={!settled.some((wish) => shown.has(wish))}>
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
      <div className="flex items-center justify-between gap-x-2">
        <h2 id={id} className="text-2xl font-extrabold max-[22rem]:text-xl">
          {props.title}
        </h2>
        {props.aside}
      </div>
      {props.children}
    </section>
  );
}
