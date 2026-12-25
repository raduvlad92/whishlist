import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { hasPassed, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { CloseList } from "./CloseList.tsx";
import { formatDate, formatDay, today } from "./dates.ts";
import { Ideas } from "./Ideas.tsx";
import { Links } from "./Links.tsx";
import { explain } from "./refusals.ts";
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

/** One list. Nothing here can show that a gift was chosen, because the data never says so. */
export function ListPage() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const links = useQuery(api.owner.shares.forList, { listId: listId! });
  const batches = useQuery(api.owner.imports.unfinished, { listId: listId! });
  // Together, so that the ideas do not jump when the rest arrives.
  if (list === undefined || links === undefined || batches === undefined) return <Loading />;
  if (list === null) return <Missing />;

  const { title, profileName, occasionDate } = list;
  const date = occasionDate && ` · ${formatDate(occasionDate, getLocale())}`;
  const intro = `${m.for_person({ name: profileName })}${date ?? ""}`;
  const ideas = <Ideas key={list.id} list={list} batches={batches} />;
  if (!isOpen(list)) {
    return (
      // Its own key, so that focus moves here when the list is closed.
      <Screen key="closed" title={title} intro={intro}>
        <Closed list={list} />
        {ideas}
      </Screen>
    );
  }
  const isOver = hasPassed(list, today());
  return (
    <Screen key="open" title={title} intro={intro}>
      <div className="mt-1 -ml-2 flex flex-wrap">
        <Link to="edit" className={buttonStyle("quiet")}>
          {m.edit_list()}
        </Link>
        <Link to="copy" className={buttonStyle("quiet")}>
          {m.copy_list()}
        </Link>
      </div>
      {isOver && (
        <section className="mt-4 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-xl font-semibold">{m.day_passed()}</h2>
          <p className="mt-1 mb-3">{m.day_passed_body()}</p>
          <CloseList list={list} look="secondary" />
        </section>
      )}
      <Links list={list} links={links} />
      {ideas}
      {!isOver && (
        <div className="mt-8 border-t border-line pt-4">
          <CloseList list={list} look="quiet" />
        </div>
      )}
    </Screen>
  );
}

/** What is left to do with a list that is over. */
function Closed({ list }: { list: OwnList }) {
  const setArchived = useMutation(api.owner.lists.setArchived);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const isArchived = list.state === "archived";

  async function move() {
    setProblem(null);
    try {
      await setArchived({ listId: list.id, archived: !isArchived });
      setStatus(isArchived ? m.not_in_archive() : "");
    } catch (error) {
      setProblem(explain(error));
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
      <p className="font-semibold">
        {m.closed_on({ date: formatDay(list.closedAt!, getLocale()) })}
      </p>
      <p className="mt-1">{m.closed_body()}</p>
      <p role="status">{isArchived ? m.in_archive() : status}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="copy" className={buttonStyle()}>
          {m.copy_list()}
        </Link>
        <Button look="secondary" onClick={() => void move()}>
          {isArchived ? m.take_from_archive() : m.move_to_archive()}
        </Button>
      </div>
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}
