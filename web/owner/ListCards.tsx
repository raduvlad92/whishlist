import { Link } from "react-router";
import { hasPassed, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Present } from "../ui/Parcel.tsx";
import { Themed } from "../ui/Themed.tsx";
import { formatDate, formatDay, timeUntil, today } from "./dates.ts";
import type { OwnListSummary } from "./Lists.tsx";

type Props = { lists: OwnListSummary[]; /** Depends on what stands above the cards. */ level?: 2 | 3 };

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
            <Present className="w-24 sm:w-32" />
            <div className="min-w-0 flex-1 p-4 sm:p-5">
              <Title className="text-2xl font-extrabold wrap-anywhere">
                {/* The link covers the whole card, but is read out as just the title. */}
                <Link to={`/lists/${list.id}`} className="after:absolute after:inset-0">
                  {list.title}
                </Link>
              </Title>
              <p className="mt-1 text-muted">
                {m.for_person({ name: list.profileName })}
                {list.occasionDate && ` · ${formatDate(list.occasionDate, getLocale())}`}
              </p>
              <When list={list} />
              <p className="mt-2 text-muted">{stateOf(list)}</p>
            </div>
          </Themed>
        </li>
      ))}
    </ul>
  );
}

/** How close the day is, because that decides what to do next. */
export function When({ list }: { list: Pick<OwnListSummary, "occasionDate" | "state"> }) {
  if (!isOpen(list) || !list.occasionDate) return null;
  const isOver = hasPassed(list, today());
  return (
    <p className="mt-2 w-fit rounded-sm bg-tint px-2 py-0.5 font-bold text-accent">
      {isOver ? m.day_passed() : timeUntil(list.occasionDate, getLocale())}
    </p>
  );
}

function stateOf({ closedAt, hasLinks }: OwnListSummary): string {
  if (closedAt !== null) return m.closed_on({ date: formatDay(closedAt, getLocale()) });
  return hasLinks ? m.shared() : m.not_shared();
}
