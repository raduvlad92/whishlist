import type { FunctionReturnType } from "convex/server";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import type { api } from "../../convex/_generated/api.js";
import type { Sort } from "../../shared/browse.ts";
import { publicKind } from "../../shared/kinds.ts";
import { isOpen } from "../../shared/lists.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { arrange, wholeList } from "../ui/arrange.ts";
import { buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Options } from "../ui/Options.tsx";
import { kindText, priceSummary } from "../ui/words.ts";
import { Finder } from "./Finder.tsx";
import { type OwnLink, shownPart } from "./Links.tsx";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { QuickAdd } from "./QuickAdd.tsx";
import { useView } from "./views.ts";

const SORTS: Sort[] = ["list", "wanted", "newest", "price"];

/** What the page for a single idea says when it leads back here. */
export type FromIdea = { saved?: string; removed?: string } | null;

type Props = {
  /** A closed list can still be read, but offers nothing to change. */
  list: OwnList;
  batches: FunctionReturnType<typeof api.owner.imports.unfinished>;
  /** They never show new ideas by themselves. */
  links: OwnLink[];
};

/** The ideas on a list. Each one opens on a page of its own, where everything can be changed. */
export function Ideas({ list, batches, links }: Props) {
  const from = useLocation().state as FromIdea;
  const [announcement, setAnnouncement] = useState("");
  // After the page appeared, because screen readers only notice changes to a region they know.
  useEffect(() => {
    if (from?.removed) setAnnouncement(m.removed({ title: from.removed }));
    else if (from?.saved) setAnnouncement(m.saved());
  }, [from]);
  const [view, change] = useView(list.id, wholeList);
  const { wishes } = list;
  const canChange = isOpen(list);
  const arranged = arrange(wishes, view);
  const { ideas, shown, isFiltered } = arranged;
  return (
    <section aria-labelledby="ideas">
      <h2 id="ideas" className="text-2xl font-extrabold">
        {m.ideas()}
      </h2>
      <p role="status" className={from?.removed ? "mt-1 font-medium" : "sr-only"}>
        {announcement}
      </p>
      {canChange && (
        <>
          <QuickAdd list={list} links={links} onAdded={() => change(wholeList)} />
          <div className="mt-1 -ml-2 flex flex-wrap">
            <Link to="wishes/new" className={buttonStyle("quiet")}>
              {m.add_with_details()}
            </Link>
            {wishes.length > 1 && (
              <Link to="order" className={buttonStyle("quiet")}>
                {m.change_order()}
              </Link>
            )}
          </div>
          {batches.map(({ id, waiting }) => (
            <Link key={id} to={`paste/${id}`} className={buttonStyle("secondary", "mt-2")}>
              {m.unfinished_paste({ count: waiting })}
            </Link>
          ))}
        </>
      )}
      {wishes.length === 0 && (
        <p className="mt-4 text-lg text-muted">{canChange ? m.no_ideas() : m.no_ideas_left()}</p>
      )}
      <Finder
        view={view}
        arranged={arranged}
        count={shown.size}
        isFiltered={isFiltered}
        sorts={SORTS}
        onChange={change}
        onShowAll={() => change({ ...wholeList, sort: view.sort, currency: view.currency })}
      />
      {canChange ? (
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet empty:hidden">
          {ideas.map((wish) => (
            <Row
              key={wish.id}
              wish={wish}
              isHidden={!shown.has(wish)}
              isSaved={from?.saved === wish.id}
              isPrivate={
                links.length > 0 && links.every((link) => shownPart(link, wish) === "none")
              }
            />
          ))}
        </ul>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {ideas.map((wish) => {
            const kind = publicKind(wish.kind);
            return (
              <li key={wish.id} hidden={!shown.has(wish)}>
                <Card idea={{ ...wish, kind }}>
                  <Options kind={kind} options={wish.options} />
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type RowProps = {
  wish: OwnWish;
  isHidden: boolean;
  /** The organiser just came back from changing it. */
  isSaved: boolean;
  /** There are links, but none of them shows it. */
  isPrivate: boolean;
};

function Row({ wish, isHidden, isSaved, isPrivate }: RowProps) {
  const link = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    if (!isSaved) return;
    link.current?.focus({ preventScroll: true });
    link.current?.scrollIntoView({ block: "center" });
  }, [isSaved]);

  const { kind, title, mostWanted, options, tags } = wish;
  const labels = options.map(({ label }) => label).filter(Boolean);
  const shops = options.flatMap(({ offers }) => offers.map(({ url }) => shopHost(url)));
  const details = [
    kindText(kind),
    labels.join(", "),
    [...new Set(shops)].join(", "),
    tags.map((tag) => `#${tag}`).join(" "),
  ];
  const line = details.filter(Boolean).join(" · ");
  const price = priceSummary(kind, options);
  return (
    <li
      hidden={isHidden}
      className={`relative flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-tint ${isSaved ? "bg-tint" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <h3 className="text-lg leading-snug font-bold wrap-anywhere">
          <Link ref={link} to={`wishes/${wish.id}`} className="after:absolute after:inset-0">
            {title}
          </Link>
          {mostWanted && (
            <>
              <Icon name="star" className="mb-1 ml-1.5 inline size-4 text-accent" />
              <span className="sr-only">{m.most_wanted()}</span>
            </>
          )}
        </h3>
        {line && <p className="truncate text-muted">{line}</p>}
        {isPrivate && (
          <p className="flex items-center gap-1 text-sm font-semibold text-muted">
            <Icon name="hidden" className="size-4" />
            {m.not_in_links()}
          </p>
        )}
        {isSaved && (
          <p className="flex items-center gap-1 text-sm font-bold text-accent">
            <Icon name="check" className="size-4" />
            {m.saved()}
          </p>
        )}
      </div>
      {price && <p className="shrink-0 font-bold">{price}</p>}
      <Icon name="next" className="size-5 text-accent" />
    </li>
  );
}
