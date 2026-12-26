import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { containsWords } from "../../shared/browse.ts";
import { byRelevance, isOpen } from "../../shared/lists.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { today } from "./dates.ts";
import { DraftForm } from "./Home.tsx";
import { ListCards } from "./ListCards.tsx";
import { explainRoom } from "./refusals.ts";
import { Loading, Screen } from "./Screen.tsx";
import { Sections } from "./Sections.tsx";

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
  const openCount = lists.filter(isOpen).length;
  const room = explainRoom("lists", openCount);
  return (
    <Screen
      title={m.my_lists()}
      isWide
      frame={(heading) => (
        <>
          <Sections />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            {heading}
            {lists.length > 0 && openCount < LIMITS.lists && (
              <Link to="/lists/new" className={buttonStyle()}>
                <Icon name="plus" />
                {m.start_list()}
              </Link>
            )}
          </div>
        </>
      )}
    >
      {room && <p className="mt-3 text-muted">{room}</p>}
      {/* Without any list, the only thing to do is to start one, so that is what is here. */}
      {lists.length === 0 && (
        <section aria-labelledby="start" className="mt-5 max-w-2xl">
          <h2 id="start" className="mb-4 text-2xl font-extrabold">
            {m.start_first_list()}
          </h2>
          <DraftForm />
        </section>
      )}
      {isUseful && (
        <div role="search" className="mt-6 max-w-md">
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
          <h2 className="mt-10 text-2xl font-extrabold">{m.closed_lists()}</h2>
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
