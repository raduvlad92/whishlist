import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { formatPrice } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { formatDate } from "./dates.ts";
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
  const [announcement, setAnnouncement] = useState("");
  const ideas = useRef<HTMLHeadingElement>(null);
  if (list === undefined) return <Loading />;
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
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h2 ref={ideas} tabIndex={-1} className="text-2xl font-semibold">
          {m.ideas()}
        </h2>
        <Link to="wishes/new" className={buttonStyle()}>
          {m.add_idea()}
        </Link>
      </div>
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
  const [asking, setAsking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const keep = () => {
    flushSync(() => setAsking(false));
    opener.current?.focus();
  };

  async function remove() {
    setRemoving(true);
    try {
      await withdraw({ wishId: wish.id, revision: wish.revision });
      onRemoved();
    } catch (error) {
      setRemoving(false);
      setAsking(false);
      setProblem(refusalOf(error) === "conflict" ? m.changed_while_removing() : explain(error));
    }
  }

  const options = wish.options.flatMap(({ id, label, price }) => {
    const text = [label, price && formatPrice(price, getLocale())].filter(Boolean).join(" · ");
    return text ? [<li key={id}>{text}</li>] : [];
  });
  return (
    <article className="rounded-2xl border border-line bg-surface p-5">
      <h3 className="font-display text-lg font-semibold text-balance">{wish.title}</h3>
      {wish.note && <p className="mt-1 whitespace-pre-line text-muted">{wish.note}</p>}
      {wish.kind === "any_one" && <p className="mt-2 text-sm font-semibold">{m.any_one()}</p>}
      {options.length > 0 && <ul className="mt-1">{options}</ul>}
      {problem && <Notice>{problem}</Notice>}
      {asking ? (
        <div role="group" aria-label={m.remove_question()} className="mt-4">
          <p className="font-medium">{m.remove_question()}</p>
          {/* Always the same words. A different warning for a chosen gift would give it away. */}
          <p className="mt-1 text-muted">{m.remove_consequence()}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button autoFocus disabled={removing} onClick={() => void remove()}>
              {m.remove_yes()}
            </Button>
            <Button look="secondary" disabled={removing} onClick={keep}>
              {m.release_no()}
            </Button>
          </div>
        </div>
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
            onClick={() => setAsking(true)}
          >
            {m.remove()}
          </Button>
        </div>
      )}
    </article>
  );
}
