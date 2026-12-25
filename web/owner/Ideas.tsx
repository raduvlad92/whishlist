import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import type { Sort } from "../../shared/browse.ts";
import { isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { arrange, Finder, wholeList } from "../ui/Finder.tsx";
import { Chips, PriceTag } from "../ui/Chips.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Shops } from "../ui/Shops.tsx";
import { Terms } from "../ui/Terms.tsx";
import { priceSummary, priceText } from "../ui/words.ts";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { QuickAdd } from "./QuickAdd.tsx";
import { explain, refusalOf } from "./refusals.ts";
import { Notice } from "./Screen.tsx";
import { useView } from "./views.ts";

const SORTS: Sort[] = ["list", "wanted", "newest", "price"];

type Props = {
  /** A closed list can still be read, but offers nothing to change. */
  list: OwnList;
  batches: FunctionReturnType<typeof api.owner.imports.unfinished>;
  /** Whether there are links, which never show new ideas by themselves. */
  isShared: boolean;
};

/** The ideas on a list, with everything that can be done with them. */
export function Ideas({ list, batches, isShared }: Props) {
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const [view, change] = useView(list.id, wholeList);
  const { wishes } = list;
  const canChange = isOpen(list);
  const arranged = arrange(wishes, view);
  const { ideas, shown, isFiltered } = arranged;
  return (
    <section>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <h2 ref={heading} tabIndex={-1} className="text-2xl font-extrabold">
        {m.ideas()}
      </h2>
      {canChange && (
        <>
          <QuickAdd list={list} isShared={isShared} onAdded={() => change(wholeList)} />
          <div className="mt-2 -ml-2 flex flex-wrap">
            <Link to="wishes/new" className={buttonStyle("quiet")}>
              {m.add_with_details()}
            </Link>
            <Link to="paste" className={buttonStyle("quiet")}>
              {m.paste_links()}
            </Link>
            {wishes.length > 1 && (
              <Link to="order" className={buttonStyle("quiet")}>
                {m.change_order()}
              </Link>
            )}
          </div>
        </>
      )}
      {canChange &&
        batches.map(({ id, waiting }) => (
          <Link key={id} to={`paste/${id}`} className={buttonStyle("secondary", "mt-2")}>
            {m.unfinished_paste({ count: waiting })}
          </Link>
        ))}
      {wishes.length === 0 && (
        <p className="mt-4 text-lg text-muted">{canChange ? m.no_ideas() : m.no_ideas_left()}</p>
      )}
      <Finder
        view={view}
        arranged={arranged}
        count={shown.size}
        isFiltered={isFiltered}
        sorts={SORTS}
        onChange={change}
        onShowAll={() => change({ ...wholeList, sort: view.sort, currency: view.currency })}
      />
      <ul className="mt-5 divide-y divide-line rounded-md bg-surface shadow-sheet empty:hidden">
        {ideas.map((wish) => (
          <li key={wish.id} hidden={!shown.has(wish)} className="p-4 sm:p-5">
            <Wish
              wish={wish}
              canChange={canChange}
              onRemoved={() => {
                setAnnouncement(m.removed({ title: wish.title }));
                heading.current?.focus();
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

type WishProps = { wish: OwnWish; canChange: boolean; onRemoved: () => void };

function Wish({ wish, canChange, onRemoved }: WishProps) {
  const withdraw = useMutation(api.owner.wishes.withdraw);
  const headingId = useId();
  const { asking, opener, ask, close } = useQuestion();
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function remove() {
    setRemoving(true);
    try {
      await withdraw({ wishId: wish.id, revision: wish.revision });
      onRemoved();
    } catch (error) {
      setRemoving(false);
      close();
      setProblem(refusalOf(error) === "conflict" ? m.changed_while_removing() : explain(error));
    }
  }

  const hasSeveral = wish.options.length > 1;
  const options = wish.options.flatMap(({ id, label, price, offers }) => {
    // The price of a single option stands beside the title.
    const amount = hasSeveral && price && priceText(wish.kind, price);
    const text = [label, amount].filter(Boolean).join(" · ");
    if (!text && offers.length === 0) return [];
    return [
      <li key={id} className="flex flex-wrap items-center gap-x-4">
        {text && <span className="wrap-anywhere">{text}</span>}
        <Shops kind={wish.kind} offers={offers} />
      </li>,
    ];
  });
  const price = priceSummary(wish.kind, wish.options);
  return (
    <article aria-labelledby={headingId}>
      <Chips kind={wish.kind} mostWanted={wish.mostWanted} />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3
          id={headingId}
          className="min-w-0 flex-1 basis-40 text-xl font-extrabold wrap-anywhere"
        >
          {wish.title}
        </h3>
        {price && <PriceTag>{price}</PriceTag>}
      </div>
      {wish.note && <p className="mt-1 whitespace-pre-line text-muted">{wish.note}</p>}
      <Terms terms={wish.terms} />
      {options.length > 0 && <ul className="mt-1">{options}</ul>}
      {wish.tags.length > 0 && (
        <p className="mt-1 text-muted">
          {m.tagged()} {wish.tags.join(", ")}
        </p>
      )}
      {problem && <Notice>{problem}</Notice>}
      {!canChange ? null : asking ? (
        <Question
          question={m.remove_question()}
          // Always the same words. A different warning for a chosen gift would give it away.
          consequence={m.remove_consequence()}
          yes={m.remove_yes()}
          busy={removing}
          onYes={() => void remove()}
          onNo={close}
        />
      ) : (
        <div className="mt-1 -mb-2 -ml-2 flex flex-wrap gap-2">
          <Link
            to={`wishes/${wish.id}`}
            aria-label={m.edit_idea({ title: wish.title })}
            className={buttonStyle("quiet")}
          >
            <Icon name="edit" />
            {m.edit()}
          </Link>
          <Button
            ref={opener}
            look="quiet"
            aria-label={m.remove_idea({ title: wish.title })}
            onClick={ask}
          >
            <Icon name="remove" />
            {m.remove()}
          </Button>
        </div>
      )}
    </article>
  );
}
