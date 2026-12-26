import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { optionExcess, withinCap } from "../../shared/caps.ts";
import type { Language } from "../../shared/languages.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { languageNames, regionalLocale } from "../ui/language.ts";
import { amountOf } from "../ui/words.ts";
import { formatDate, lastDayBefore } from "./dates.ts";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { explain, explainRoom } from "./refusals.ts";

export type Role = "guest" | "recipient";
export type OwnLink = FunctionReturnType<typeof api.owner.shares.forList>[number];

/** Who a link is for, in the organiser's words. */
export const audience = (role: Role, list: OwnList) =>
  role === "guest" ? m.for_givers() : m.for_person({ name: list.profileName });

type Expiring = { expiresAt: number | null };
export const hasEnded = ({ expiresAt }: Expiring) => expiresAt !== null && expiresAt <= Date.now();

const lastDay = (expiresAt: number) => ({
  date: formatDate(lastDayBefore(expiresAt), regionalLocale()),
});
export const worksUntil = (expiresAt: number) => m.link_works_until(lastDay(expiresAt));
export const endedOn = (expiresAt: number) => m.link_ended(lastDay(expiresAt));

export const languageOf = (language: Language) =>
  m.link_language_is({ language: languageNames[language] });

const count = (options: OwnWish["options"]) => ({
  options: options.length,
  offers: options.reduce((sum, { offers }) => sum + offers.length, 0),
});
const isAtLeast = (a: ReturnType<typeof count>, b: ReturnType<typeof count>) =>
  a.options >= b.options && a.offers >= b.offers;

/**
 * How much of an idea a link shows. Only what was selected, so something may have come later. "all"
 * means everything within the link's highest price, and "unfit" that nothing is.
 */
export function shownPart(
  { ideas, cap }: OwnLink,
  { id, kind, options }: OwnWish,
): "none" | "part" | "all" | "unfit" {
  const possible = count(options.flatMap((option) => withinCap(kind, option, cap) ?? []));
  const shown = ideas.find(({ wishId }) => wishId === id);
  if (!shown) return possible.options > 0 ? "none" : "unfit";
  return isAtLeast(shown, possible) ? "all" : "part";
}

/** Ideas that were only jotted down have no price, so a link with a highest price can't take them. */
export const lacksPrice = ({ cap }: OwnLink, { kind, options }: OwnWish) =>
  options.every((option) => optionExcess(kind, option, cap) === "unpriced");

/** Whether the highest price of a link leaves out some of an idea. */
export const isLimited = ({ cap }: OwnLink, { kind, options }: OwnWish) =>
  !isAtLeast(
    count(options.flatMap((option) => withinCap(kind, option, cap) ?? [])),
    count(options),
  );

/** Puts ideas on a link or takes them off. Nobody has to wait before pressing the next button. */
export function useShowing() {
  const show = useMutation(api.owner.shares.showWish);
  const [problem, setProblem] = useState<string | null>(null);
  const last = useRef(Promise.resolve());
  return {
    problem,
    change: (link: OwnLink, wishes: OwnWish[], shown: boolean) => {
      setProblem(null);
      last.current = last.current.then(async () => {
        try {
          for (const { id: wishId, revision } of wishes) {
            await show({ shareId: link.id, wishId, revision, shown });
          }
        } catch (error) {
          setProblem(explain(error));
        }
      });
    },
  };
}

/** On a phone, more links than this would push the ideas off the screen. */
const FEW = 2;

/** Whether people can open a link, if there is anything to say about that. */
function State({ suspended, expiresAt }: Pick<OwnLink, "suspended" | "expiresAt">) {
  if (suspended) return <p className="font-medium text-danger">{m.link_stopped()}</p>;
  if (expiresAt === null) return null;
  return (
    <p className="text-muted">
      {hasEnded({ expiresAt }) ? endedOn(expiresAt) : worksUntil(expiresAt)}
    </p>
  );
}

type Props = { list: OwnList; links: OwnLink[] };

/** The links of a list. Says nothing about what happened through them. */
export function Links({ list, links }: Props) {
  const [showsAll, setShowsAll] = useState(links.length <= FEW + 1);
  const total = list.wishes.length;
  const room = explainRoom("linksPerList", links.length);
  if (links.length === 0 && total === 0) return null;
  const create = (look: "primary" | "quiet", className: string) => (
    <Link to="links/new" className={buttonStyle(look, className)}>
      {look === "quiet" && <Icon name="plus" className="size-4" />}
      {m.create_link()}
    </Link>
  );
  return (
    <section
      aria-labelledby="links"
      className="overflow-hidden rounded-md bg-surface shadow-sheet lg:sticky lg:top-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-4 pt-2 pb-1">
        <h2 id="links" className="py-1.5 text-xl font-extrabold">
          {m.links()}
        </h2>
        {links.length > 0 &&
          links.length < LIMITS.linksPerList &&
          total > 0 &&
          create("quiet", "-mr-2")}
      </div>
      {room && <p className="px-4 pb-3 text-muted">{room}</p>}
      {links.length === 0 ? (
        <div className="px-4 pb-4">
          <p>{m.no_links()}</p>
          {create("primary", "mt-3 w-full")}
        </div>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {links.map(({ id, label, role, ideas, cap, ...link }, index) => (
            <li
              key={id}
              className={`relative flex items-center gap-3 px-4 py-2.5 hover:bg-tint ${showsAll || index < FEW ? "" : "max-lg:hidden"}`}
            >
              <div className="min-w-0 flex-1">
                <h3 className="text-lg leading-snug font-bold wrap-anywhere">
                  <Link to={`links/${id}`} className="after:absolute after:inset-0">
                    {label}
                  </Link>
                </h3>
                <p className="text-muted">
                  {audience(role, list)} · {m.ideas_shown({ count: ideas.length, total })}
                  {cap && ` · ${m.link_cap_short({ amount: amountOf(cap) })}`}
                </p>
                <State {...link} />
              </div>
              <Icon name="next" className="size-5 text-accent" />
            </li>
          ))}
        </ul>
      )}
      {!showsAll && (
        <Button
          look="quiet"
          className="w-full border-t border-line lg:hidden"
          onClick={() => setShowsAll(true)}
        >
          {m.all_links({ count: links.length })}
        </Button>
      )}
    </section>
  );
}
