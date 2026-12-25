import { useQuery } from "convex/react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { buttonStyle } from "../ui/Button.tsx";
import { formatDate } from "./dates.ts";
import { Loading, Screen } from "./Screen.tsx";

export function Lists() {
  const lists = useQuery(api.owner.lists.mine);
  if (!lists) return <Loading />;
  return (
    <Screen title={m.my_lists()} intro={lists.length === 0 ? m.no_lists() : undefined}>
      <ul className="mt-6 grid gap-3">
        {lists.map((list) => (
          <li
            key={list.id}
            className="relative rounded-2xl border border-line bg-surface p-5 hover:border-accent"
          >
            <h2 className="text-xl font-semibold text-balance">
              {/* The link covers the whole card, but is read out as just the title. */}
              <Link to={`/lists/${list.id}`} className="after:absolute after:inset-0">
                {list.title}
              </Link>
            </h2>
            <p className="mt-1 text-muted">
              {m.for_person({ name: list.profileName })}
              {list.occasionDate && ` · ${formatDate(list.occasionDate, getLocale())}`}
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/" className={buttonStyle()}>
          {m.start_list()}
        </Link>
        <Link to="/private" className={buttonStyle("secondary")}>
          {m.private_ideas()}
        </Link>
      </div>
    </Screen>
  );
}
