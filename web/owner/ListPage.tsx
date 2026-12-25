import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { MostWanted } from "../ui/MostWanted.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Shops } from "../ui/Shops.tsx";
import { formatDate } from "./dates.ts";
import { Links } from "./Links.tsx";
import { explain, refusalOf } from "./refusals.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";

export type OwnList = NonNullable<FunctionReturnType<typeof api.owner.lists.get>>;
export type OwnWish = OwnList["wishes"][number];

export function Missing() {
  return (
    <Screen title={m.not_found_title()} intro={m.gone()}>
      <Link to="/lists" className={buttonStyle("primary", "mt-6")}>
        {m.my_lists()}
      </Link>
    </Screen>
  );
}

/** Editing a list. Nothing here can show that a gift was chosen, because the data never says so. */
export function ListPage() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const links = useQuery(api.owner.shares.forList, { listId: listId! });
  const batches = useQuery(api.owner.imports.unfinished, { listId: listId! });
  const [announcement, setAnnouncement] = useState("");
  const ideas = useRef<HTMLHeadingElement>(null);
  // Together, so that the ideas do not jump when the rest arrives.
  if (list === undefined || links === undefined || batches === undefined) return <Loading />;
  if (list === null) return <Missing />;

  const { title, profileName, occasionDate, wishes } = list;
  const date = occasionDate && ` · ${formatDate(occasionDate, getLocale())}`;
  return (
    <Screen title={title} intro={`${m.for_person({ name: profileName })}${date ?? ""}`}>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <Link to="edit" className={buttonStyle("quiet", "mt-1 -ml-2")}>
        {m.edit_list()}
      </Link>
      <Links list={list} links={links} />
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 ref={ideas} tabIndex={-1} className="text-2xl font-semibold">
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
      <ul className="mt-4 grid gap-3">
        {wishes.map((wish) => (
          <li key={wish.id}>
            <Wish
              wish={wish}
              onRemoved={() => {
                setAnnouncement(m.removed({ title: wish.title }));
                ideas.current?.focus();
              }}
            />
          </li>
        ))}
      </ul>
    </Screen>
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
