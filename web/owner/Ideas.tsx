import type { FunctionReturnType } from "convex/server";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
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
import { TranslatedNotice } from "../ui/TranslatedNotice.tsx";
import { kindText, priceSummary } from "../ui/words.ts";
import { Finder } from "./Finder.tsx";
import { type OwnLink, shownPart } from "./Links.tsx";
import type { OwnWish } from "./ListPage.tsx";
import { pictureOf } from "./OwnPicture.tsx";
import { QuickAdd } from "./QuickAdd.tsx";
import type { ReadList } from "./reading.ts";
import { useNews } from "./Screen.tsx";
import { Thumb } from "./Thumb.tsx";
import { useView } from "./views.ts";

const SORTS: Sort[] = ["list", "wanted", "newest", "price"];

/** What the page for a single idea says when it leads back here. */
export type FromIdea = { saved: string; removed: string };

type Props = {
  /** A closed list can still be read, but offers nothing to change. */
  list: ReadList;
  batches: FunctionReturnType<typeof api.owner.imports.unfinished>;
  links: OwnLink[];
};

/** The ideas on a list. Each one opens on a page of its own, where everything can be changed. */
export function Ideas({ list, batches, links }: Props) {
  const { saved, removed } = useNews<FromIdea>();
  const [announcement, setAnnouncement] = useState("");
  // After the page appeared, because screen readers only notice changes to a region they know.
  useEffect(() => {
    if (removed) setAnnouncement(m.removed({ title: removed }));
    else if (saved) setAnnouncement(m.saved());
  }, [saved, removed]);
  const [view, change] = useView(list.id, wholeList);
  const { wishes } = list;
  const canChange = isOpen(list);
  const arranged = arrange(wishes, view);
  const { ideas, shown, isFiltered } = arranged;
  const hasPictures = wishes.some(({ picture }) => picture !== null);
  return (
    <section aria-labelledby="ideas">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="ideas" className="text-2xl font-extrabold">
          {m.ideas()}
        </h2>
        {canChange && wishes.length > 1 && (
          <Link to="order" className={buttonStyle("quiet", "-mr-2")}>
            {m.change_order()}
          </Link>
        )}
      </div>
      <p role="status" className={removed ? "mt-1 font-medium" : "sr-only"}>
        {announcement}
      </p>
      {canChange && (
        <>
          <QuickAdd list={list} links={links} onAdded={() => change(wholeList)} />
          {batches.map(({ id, waiting }) => (
            <Link key={id} to={`paste/${id}`} className={buttonStyle("secondary", "mt-3")}>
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
      <TranslatedNotice texts={list.translated} className="mt-3 -mb-2" />
      {canChange ? (
        <ul
          aria-labelledby="ideas"
          className="mt-4 divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet empty:hidden"
        >
          {ideas.map((wish) => (
            <Row
              key={wish.id}
              wish={wish}
              hasPictures={hasPictures}
              isHidden={!shown.has(wish)}
              isSaved={saved === wish.id}
              hint={hintAbout(wish, links)}
            />
          ))}
        </ul>
      ) : (
        <ul
          aria-labelledby="ideas"
          className={`mt-4 grid gap-4 md:grid-cols-2 ${hasPictures ? "items-start" : ""}`}
        >
          {ideas.map((wish) => {
            const kind = publicKind(wish.kind);
            return (
              <li key={wish.id} hidden={!shown.has(wish)}>
                <Card idea={{ ...wish, kind }} picture={pictureOf(wish)}>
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

/** What people with a link don't see, unless it is what the organiser expects. */
function hintAbout(wish: OwnWish, links: OwnLink[]): string | null {
  // On a link that follows the list, this is only its highest price at work.
  const holding = links.find(({ held, follows }) => !follows && held.includes(wish.id));
  if (holding) {
    const link = holding.label;
    const isLeft = holding.ideas.some(({ wishId }) => wishId === wish.id);
    return isLeft ? m.held_part_in({ link }) : m.held_in({ link });
  }
  const parts = links.map((link) => shownPart(link, wish));
  if (parts.length > 0 && !parts.includes("part") && !parts.includes("all")) {
    return m.not_in_links();
  }
  return parts.includes("part") ? m.shown_part() : null;
}

type RowProps = {
  wish: OwnWish;
  /** Some idea on the list has one. Then they all leave room for it, so that the names line up. */
  hasPictures: boolean;
  isHidden: boolean;
  /** The organiser just came back from changing it. */
  isSaved: boolean;
  /** What to know about its links, if anything. */
  hint: string | null;
};

function Row({ wish, hasPictures, isHidden, isSaved, hint }: RowProps) {
  const link = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    if (!isSaved) return;
    link.current?.focus({ preventScroll: true });
    link.current?.scrollIntoView({ block: "center" });
  }, [isSaved]);

  const { kind, title, mostWanted, copies, options, tags } = wish;
  const labels = options.map(({ label }) => label).filter(Boolean);
  const shops = options.flatMap(({ offers }) => offers.map(({ url }) => shopHost(url)));
  const details = [
    kindText(kind),
    copies === "any" ? m.wanted_any() : copies > 1 && m.copies_for({ count: copies }),
    labels.join(", "),
    [...new Set(shops)].join(", "),
    tags.map((tag) => `#${tag}`).join(" "),
  ];
  const line = details.filter(Boolean).join(" · ");
  const price = priceSummary(kind, options);
  return (
    <li
      hidden={isHidden}
      className={`relative flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-tint active:bg-tint ${isSaved ? "bg-tint" : ""}`}
    >
      {hasPictures && <Thumb idea={wish} />}
      <div className="min-w-0 flex-1">
        <h3 className="leading-snug font-bold long-words sm:text-lg">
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
        {line && <p className="line-clamp-2 text-muted wrap-anywhere">{line}</p>}
        {hint && (
          <p className="flex items-center gap-1 text-sm font-semibold text-muted">
            <Icon name="hidden" className="size-4" />
            {hint}
          </p>
        )}
        {isSaved && (
          <p className="flex items-center gap-1 text-sm font-bold text-accent">
            <Icon name="check" className="size-4" />
            {m.saved()}
          </p>
        )}
      </div>
      {price && <p className="shrink-0 font-bold tabular-nums">{price}</p>}
      <Icon
        name="next"
        className={`size-5 text-accent ${hasPictures ? "max-[23rem]:hidden" : ""}`}
      />
    </li>
  );
}
