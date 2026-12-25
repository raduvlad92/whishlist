import type { FunctionReturnType } from "convex/server";
import { Link } from "react-router";
import type { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import type { OwnList } from "./ListPage.tsx";

export type Role = "guest" | "recipient";

/** Who a link is for, in the organiser's words. */
export const audience = (role: Role, list: OwnList) =>
  role === "guest" ? m.for_givers() : m.for_person({ name: list.profileName });

type Props = { list: OwnList; links: FunctionReturnType<typeof api.owner.shares.forList> };

/** The links of a list. Says nothing about what happened through them. */
export function Links({ list, links }: Props) {
  if (links.length === 0 && list.wishes.length === 0) return null;
  return (
    <section aria-labelledby="links" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="links" className="text-2xl font-semibold">
          {m.links()}
        </h2>
        {list.wishes.length > 0 && (
          <Link to="links/new" className={buttonStyle("secondary")}>
            {m.create_link()}
          </Link>
        )}
      </div>
      {links.length === 0 && <p className="mt-2 text-muted">{m.no_links()}</p>}
      <ul className="mt-4 grid gap-3">
        {links.map(({ id, label, role, ideas }) => (
          <li
            key={id}
            className="relative rounded-2xl border border-line bg-surface p-4 hover:border-accent"
          >
            <h3 className="font-display text-lg font-semibold">
              <Link to={`links/${id}`} className="after:absolute after:inset-0">
                {label}
              </Link>
            </h3>
            <p className="text-muted">
              {audience(role, list)} · {m.idea_count({ count: ideas })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
