import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { containsWords } from "../../shared/browse.ts";
import { byRelevance, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { today } from "./dates.ts";
import { ListCards } from "./ListCards.tsx";
import { Loading, Screen } from "./Screen.tsx";

export type OwnListSummary = FunctionReturnType<typeof api.owner.lists.mine>["lists"][number];

/** With this many lists or fewer, looking is faster than searching. */
const FEW = 5;

/** Everything the organiser is working on, with whatever comes next at the top. */
export function Lists() {
  const mine = useQuery(api.owner.lists.mine);
  const [text, setText] = useState("");
  if (!mine) return <Loading />;
  const { lists, hasArchive } = mine;
  const isUseful = lists.length > FEW;
  const found = isUseful
    ? lists.filter((list) => containsWords(`${list.title}\n${list.profileName}`, text.trim()))
    : lists;
  const open = byRelevance(found.filter(isOpen), today());
  const closed = found.filter((list) => !isOpen(list));
  return (
    <Screen title={m.my_lists()} intro={lists.length === 0 ? m.no_lists() : undefined}>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/" className={buttonStyle()}>
          {m.start_list()}
        </Link>
        <Link to="/private" className={buttonStyle("secondary")}>
          {m.private_ideas()}
        </Link>
      </div>
      {isUseful && (
        <div role="search" className="mt-6">
          <Field label={m.find_list()}>
            {(control) => (
              <input
                {...control}
                type="search"
                value={text}
                autoComplete="off"
                onChange={(event) => setText(event.target.value)}
              />
            )}
          </Field>
        </div>
      )}
      <p aria-live="polite" className="mt-4 empty:mt-0">
        {lists.length > 0 && found.length === 0 && m.no_list_matches()}
      </p>
      {open.length > 0 && <ListCards lists={open} />}
      {closed.length > 0 && (
        <>
          <h2 className="mt-10 text-2xl font-semibold">{m.closed_lists()}</h2>
          <ListCards lists={closed} level={3} />
        </>
      )}
      {hasArchive && (
        <Link to="/lists/archive" className={buttonStyle("quiet", "mt-6 -ml-2")}>
          {m.archived_lists()}
        </Link>
      )}
    </Screen>
  );
}
