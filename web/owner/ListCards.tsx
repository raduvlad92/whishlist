import { Link } from "react-router";
import { hasPassed, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { Icon } from "../ui/Icon.tsx";
import { regionalLocale } from "../ui/language.ts";
import { Present } from "../ui/Parcel.tsx";
import { Themed } from "../ui/Themed.tsx";
import { formatDate, formatDay, timeUntil, today } from "./dates.ts";
import type { OwnListSummary } from "./Lists.tsx";
import { coverOf } from "./OwnPicture.tsx";

type Props = {
  lists: OwnListSummary[];
  /** Depends on what stands above the cards. */
  level?: 2 | 3;
  /** Where in a list a press leads, and what it takes along. */
  next?: { to: string; state: object };
};

export function ListCards({ lists, level = 2, next }: Props) {
  const Title = `h${level}` as const;
  return (
    <ul className="mt-5 grid gap-4 md:grid-cols-2">
      {lists.map((list) => (
        <li key={list.id}>
          <Themed
            theme={list.theme}
            className="group relative flex h-full overflow-hidden rounded-md bg-surface text-ink shadow-sheet hover:ring-2 hover:ring-accent"
          >
            <Present className="w-24 sm:w-32" picture={coverOf(list)} />
            <div className="min-w-0 flex-1 p-4 sm:p-5">
              <Title className="text-2xl font-extrabold long-words">
                {/* The link covers the whole card, but is read out as just the title. */}
                <Link
                  to={`/lists/${list.id}${next?.to ?? ""}`}
                  state={next?.state}
                  className="after:absolute after:inset-0"
                >
                  {list.title}
                </Link>
              </Title>
              <p className="mt-1 text-muted">{m.for_person({ name: list.profileName })}</p>
              <When list={list} />
              <State list={list} />
            </div>
          </Themed>
        </li>
      ))}
    </ul>
  );
}

/** The day and how close it is, because that decides what to do next. */
export function When({ list }: { list: Pick<OwnListSummary, "occasionDate" | "state"> }) {
  if (!list.occasionDate) return null;
  const locale = regionalLocale();
  const isOver = hasPassed(list, today());
  return (
    <p className="text-muted">
      {formatDate(list.occasionDate, locale)}
      {isOpen(list) && (
        <>
          {" · "}
          <span className="inline-block font-bold text-accent">
            {isOver ? m.day_passed() : timeUntil(list.occasionDate, locale)}
          </span>
        </>
      )}
    </p>
  );
}

/** Who can see it. The symbol tells lists apart before anyone has read a word. */
function State({ list: { closedAt, linkCount } }: { list: OwnListSummary }) {
  const isPrivate = closedAt !== null || linkCount === 0;
  return (
    <p className={`mt-3 flex items-start gap-1.5 font-semibold ${isPrivate ? "text-muted" : ""}`}>
      <Icon name={isPrivate ? "hidden" : "share"} className="mt-0.5 size-5" />
      {closedAt !== null
        ? m.closed_on({ date: formatDay(closedAt, regionalLocale()) })
        : linkCount > 0
          ? m.shared_links({ count: linkCount })
          : m.not_shared()}
    </p>
  );
}
