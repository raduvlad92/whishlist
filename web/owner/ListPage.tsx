import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type ReactNode, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { hasPassed, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Present } from "../ui/Parcel.tsx";
import { Themed } from "../ui/Themed.tsx";
import { CloseList } from "./CloseList.tsx";
import { formatDate, formatDay, today } from "./dates.ts";
import { Ideas } from "./Ideas.tsx";
import { Links } from "./Links.tsx";
import { When } from "./ListCards.tsx";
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
  const ideas = (
    <Ideas key={list.id} list={list} batches={batches} isShared={links.length > 0} />
  );
  const back = { to: "/lists", label: m.my_lists() };
  if (!isOpen(list)) {
    return (
      // Its own key, so that focus moves here when the list is closed.
      <Screen
        key="closed"
        title={title}
        intro={intro}
        back={back}
        isWide
        frame={(heading) => <Head list={list}>{heading}</Head>}
      >
        <Closed list={list} />
        {ideas}
      </Screen>
    );
  }
  const isOver = hasPassed(list, today());
  return (
    <Screen
      key="open"
      title={title}
      intro={intro}
      back={back}
      isWide
      frame={(heading) => (
        <Head list={list}>
          {heading}
          {!isOver && <When list={list} />}
          <div className="mt-2 -mb-2 -ml-2 flex flex-wrap">
            <Link to="edit" className={buttonStyle("quiet")}>
              <Icon name="edit" />
              {m.edit_list()}
            </Link>
          </div>
        </Head>
      )}
    >
      {isOver && (
        <section className="mt-6 rounded-md bg-surface p-5 shadow-sheet">
          <h2 className="text-xl font-extrabold">{m.day_passed()}</h2>
          <p className="mt-1 mb-4">{m.day_passed_body()}</p>
          <CloseList list={list} look="secondary" />
        </section>
      )}
      {/* An empty list has nothing to share yet, so its ideas get all the room. */}
      <div
        className={`mt-8 grid items-start gap-x-10 gap-y-8 ${links.length + list.wishes.length > 0 ? "lg:grid-cols-[19rem_1fr]" : ""}`}
      >
        <Links list={list} links={links} />
        <div className="min-w-0">{ideas}</div>
      </div>
      <div className="mt-10 flex flex-wrap items-start gap-x-4 border-t-2 border-line pt-4">
        <Link to="copy" className={buttonStyle("quiet", "-ml-2")}>
          <Icon name="copy" />
          {m.copy_list()}
        </Link>
        {!isOver && <CloseList list={list} look="quiet" />}
      </div>
    </Screen>
  );
}

/** Looks like the list does to everyone who opens a link. */
function Head({ list, children }: { list: OwnList; children: ReactNode }) {
  return (
    <Themed
      theme={list.theme}
      className="flex overflow-hidden rounded-md bg-surface text-ink shadow-sheet"
    >
      <Present className="w-20 sm:w-48" />
      <div className="min-w-0 flex-1 p-4 sm:p-6">{children}</div>
    </Themed>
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
    <div className="mt-6 mb-8 rounded-md bg-surface p-5 shadow-sheet">
      <p className="text-xl font-extrabold">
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
