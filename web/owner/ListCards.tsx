import { Link } from "react-router";
import { hasPassed, isOpen } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { formatDate, formatDay, today } from "./dates.ts";
import type { OwnListSummary } from "./Lists.tsx";

type Props = { lists: OwnListSummary[]; /** Depends on what stands above the cards. */ level?: 2 | 3 };

export function ListCards({ lists, level = 2 }: Props) {
  const Title = `h${level}` as const;
  return (
    <ul className="mt-4 grid gap-3">
      {lists.map((list) => (
        <li
          key={list.id}
          className="relative rounded-2xl border border-line bg-surface p-5 hover:border-accent"
        >
          <Title className="font-display text-xl font-semibold text-balance">
            {/* The link covers the whole card, but is read out as just the title. */}
            <Link to={`/lists/${list.id}`} className="after:absolute after:inset-0">
              {list.title}
            </Link>
          </Title>
          <p className="mt-1 text-muted">
            {m.for_person({ name: list.profileName })}
            {list.occasionDate && ` · ${formatDate(list.occasionDate, getLocale())}`}
          </p>
          <p className="text-muted">{stateOf(list)}</p>
          {isOpen(list) && hasPassed(list, today()) && (
            <p className="mt-1 font-semibold">{m.day_passed()}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function stateOf({ closedAt, hasLinks }: OwnListSummary): string {
  if (closedAt !== null) return m.closed_on({ date: formatDay(closedAt, getLocale()) });
  return hasLinks ? m.shared() : m.not_shared();
}
