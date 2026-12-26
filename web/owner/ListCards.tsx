import { Link } from "react-router";
import { hasPassed, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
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
};

export function ListCards({ lists, level = 2 }: Props) {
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
                <Link to={`/lists/${list.id}`} className="after:absolute after:inset-0">
                  {list.title}
                </Link>
              </Title>
              <p className="mt-1 text-muted">{m.for_person({ name: list.profileName })}</p>
              <When list={list} />
              <p className="mt-1 text-muted">{stateOf(list)}</p>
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

function stateOf({ closedAt, hasLinks }: OwnListSummary): string {
  if (closedAt !== null) return m.closed_on({ date: formatDay(closedAt, regionalLocale()) });
  return hasLinks ? m.shared() : m.not_shared();
}
