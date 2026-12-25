import type { FunctionReturnType } from "convex/server";
import { Link } from "react-router";
import type { api } from "../../convex/_generated/api.js";
import type { Language } from "../../shared/languages.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { languageNames } from "../ui/language.ts";
import { formatDate, lastDayBefore } from "./dates.ts";
import type { OwnList } from "./ListPage.tsx";

export type Role = "guest" | "recipient";

/** Who a link is for, in the organiser's words. */
export const audience = (role: Role, list: OwnList) =>
  role === "guest" ? m.for_givers() : m.for_person({ name: list.profileName });

type Expiring = { expiresAt: number | null };
export const hasEnded = ({ expiresAt }: Expiring) => expiresAt !== null && expiresAt <= Date.now();

const lastDay = (expiresAt: number) => ({ date: formatDate(lastDayBefore(expiresAt), getLocale()) });
export const worksUntil = (expiresAt: number) => m.link_works_until(lastDay(expiresAt));
export const endedOn = (expiresAt: number) => m.link_ended(lastDay(expiresAt));

export const languageOf = (language: Language) =>
  m.link_language_is({ language: languageNames[language] });

type Props = { list: OwnList; links: FunctionReturnType<typeof api.owner.shares.forList> };

/** The links of a list. Says nothing about what happened through them. */
export function Links({ list, links }: Props) {
  if (links.length === 0 && list.wishes.length === 0) return null;
  const canCreate = list.wishes.length > 0;
  return (
    <section
      aria-labelledby="links"
      className="overflow-hidden rounded-md bg-surface shadow-sheet lg:sticky lg:top-6"
    >
      <h2 id="links" className="px-5 pt-4 text-2xl font-extrabold">
        {m.links()}
      </h2>
      {links.length === 0 && <p className="mt-1 px-5">{m.no_links()}</p>}
      {links.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {links.map(({ id, label, role, ideas, expiresAt }) => (
            <li key={id} className="relative flex items-center gap-3 px-5 py-2 hover:bg-tint">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg leading-snug font-bold wrap-anywhere">
                  <Link to={`links/${id}`} className="after:absolute after:inset-0">
                    {label}
                  </Link>
                </h3>
                <p className="text-muted">
                  {audience(role, list)} · {m.idea_count({ count: ideas })}
                </p>
                {expiresAt !== null && (
                  <p className="text-muted">
                    {hasEnded({ expiresAt }) ? endedOn(expiresAt) : worksUntil(expiresAt)}
                  </p>
                )}
              </div>
              <Icon name="next" className="size-5 text-accent" />
            </li>
          ))}
        </ul>
      )}
      {canCreate && (
        <div className="px-5 pt-3 pb-4">
          <Link
            to="links/new"
            className={buttonStyle(links.length === 0 ? "primary" : "secondary", "w-full")}
          >
            {m.create_link()}
          </Link>
        </div>
      )}
    </section>
  );
}
