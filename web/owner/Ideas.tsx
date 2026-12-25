import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import type { Sort } from "../../shared/browse.ts";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { arrange, Finder, type View, wholeList } from "../ui/Finder.tsx";
import { MostWanted } from "../ui/MostWanted.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Shops } from "../ui/Shops.tsx";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { explain, refusalOf } from "./refusals.ts";
import { Notice } from "./Screen.tsx";

const SORTS: Sort[] = ["list", "wanted", "newest", "price"];

/** What was searched for on each list, until the page is reloaded. Editing an idea returns to it. */
const views = new Map<string, View>();

/** After adding something, because a filter could hide exactly that. */
export const showWholeList = (listId: string) => views.delete(listId);

type Props = {
  list: OwnList;
  batches: FunctionReturnType<typeof api.owner.imports.unfinished>;
};

/** The ideas on a list, with everything that can be done with them. */
export function Ideas({ list, batches }: Props) {
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState(() => views.get(list.id) ?? wholeList);
  const change = (changed: View) => {
    views.set(list.id, changed);
    setView(changed);
  };
  const { wishes } = list;
  const arranged = arrange(wishes, view);
  const { ideas, shown, isFiltered } = arranged;
  return (
    <section>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold">
          {m.ideas()}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Link to="paste" className={buttonStyle("secondary")}>
            {m.paste_links()}
          </Link>
          <Link to="wishes/new" className={buttonStyle()}>
            {m.add_idea()}
          </Link>
        </div>
      </div>
      {batches.map(({ id, waiting }) => (
        <Link key={id} to={`paste/${id}`} className={buttonStyle("quiet", "mt-2 -ml-2")}>
          {m.unfinished_paste({ count: waiting })}
        </Link>
      ))}
      {wishes.length > 1 && (
        <Link to="order" className={buttonStyle("quiet", "mt-2 -ml-2")}>
          {m.change_order()}
        </Link>
      )}
      {wishes.length === 0 && <p className="mt-4 text-muted">{m.no_ideas()}</p>}
      <Finder
        view={view}
        arranged={arranged}
        count={shown.size}
        isFiltered={isFiltered}
        sorts={SORTS}
        onChange={change}
        onShowAll={() => change({ ...wholeList, sort: view.sort, currency: view.currency })}
      />
      <ul className="mt-4 grid gap-3">
        {ideas.map((wish) => (
          <li key={wish.id} hidden={!shown.has(wish)}>
            <Wish
              wish={wish}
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

function Wish({ wish, onRemoved }: { wish: OwnWish; onRemoved: () => void }) {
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

  const options = wish.options.flatMap(({ id, label, price, offers }) => {
    const text = [label, price && formatPrice(price, getLocale())].filter(Boolean).join(" · ");
    if (!text && offers.length === 0) return [];
    return [
      <li key={id}>
        {text}
        <Shops offers={offers} />
      </li>,
    ];
  });
  return (
    <article aria-labelledby={headingId} className="rounded-2xl border border-line bg-surface p-5">
      <h3 id={headingId} className="font-display text-lg font-semibold text-balance">
        {wish.title}
      </h3>
      {wish.mostWanted && <MostWanted />}
      {wish.note && <p className="mt-1 whitespace-pre-line text-muted">{wish.note}</p>}
      {wish.kind === "any_one" && <p className="mt-2 text-sm font-semibold">{m.any_one()}</p>}
      {options.length > 0 && <ul className="mt-1">{options}</ul>}
      {wish.tags.length > 0 && (
        <p className="mt-2 text-sm text-muted">
          {m.tagged()} {wish.tags.join(", ")}
        </p>
      )}
      {problem && <Notice>{problem}</Notice>}
      {asking ? (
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
        <div className="mt-2 -mb-2 -ml-2 flex flex-wrap gap-2">
          <Link
            to={`wishes/${wish.id}`}
            aria-label={m.edit_idea({ title: wish.title })}
            className={buttonStyle("quiet")}
          >
            {m.edit()}
          </Link>
          <Button
            ref={opener}
            look="quiet"
            aria-label={m.remove_idea({ title: wish.title })}
            onClick={ask}
          >
            {m.remove()}
          </Button>
        </div>
      )}
    </article>
  );
}
