import { useMutation, useQuery } from "convex/react";
import { type ReactNode, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import type { Idea, Sort } from "../../shared/browse.ts";
import { formatPrice } from "../../shared/money.ts";
import type { Translated } from "../../shared/translations.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { regionalLocale } from "../ui/language.ts";
import { arrange, type View, wholeList } from "../ui/arrange.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { PriceTag } from "../ui/Labels.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Shops } from "../ui/Shops.tsx";
import { TranslatedNotice } from "../ui/TranslatedNotice.tsx";
import { formatDate, formatDay } from "./dates.ts";
import { Finder } from "./Finder.tsx";
import { named, type PrivateIdea } from "./privateIdea.ts";
import { privateIdeaIn, usePrivateReading } from "./reading.ts";
import { explain, explainRoom, refusalOf } from "./refusals.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";
import { Sections } from "./Sections.tsx";
import { Thumb } from "./Thumb.tsx";
import { useView } from "./views.ts";

export const PRIVATE_IDEAS = "private";
const SORTS: Sort[] = ["newest", "price"];

type Status = PrivateIdea["status"];
type PrivateView = View & { person: string };
const everything: PrivateView = { ...wholeList, sort: "newest", person: "" };

/** An idea in the shape that the finder understands. */
const findable = (idea: PrivateIdea): Idea & { idea: PrivateIdea } => ({
  title: named(idea).name,
  note: idea.note,
  person: idea.profileName,
  mostWanted: false,
  options: [
    {
      label: idea.details,
      price: idea.price,
      offers: idea.url ? [{ url: idea.url, price: null }] : [],
    },
  ],
  tags: idea.tags,
  addedAt: idea.addedAt,
  idea,
});

export function MissingPrivateIdea() {
  return (
    <Screen title={m.not_found_title()} intro={m.gone()}>
      <Link to="/private" className={buttonStyle("primary", "mt-6")}>
        {m.private_ideas()}
      </Link>
    </Screen>
  );
}

/** What the organiser remembers for other people. No link ever leads here. */
export function PrivateIdeas() {
  const saved = useQuery(api.owner.privateIdeas.mine);
  const reading = usePrivateReading();
  if (!saved || !reading) return <Loading />;
  const room = explainRoom("privateIdeas", saved.ideas.length);
  return (
    <Screen
      title={m.private_ideas()}
      isWide
      frame={(heading) => (
        <>
          <Sections />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div>
              {heading}
              <p className="mt-1 max-w-xl text-lg text-muted">{m.private_intro()}</p>
            </div>
            {saved.ideas.length < LIMITS.privateIdeas && (
              <Link to="/private/new" className={buttonStyle()}>
                <Icon name="plus" />
                {m.add_private_idea()}
              </Link>
            )}
          </div>
        </>
      )}
    >
      {room && <p className="mt-3 text-muted">{room}</p>}
      {saved.ideas.length > 0 ? (
        <Saved
          ideas={saved.ideas.map((idea) => privateIdeaIn(reading.read, idea))}
          people={saved.people}
          translated={reading.translated}
        />
      ) : (
        <p className="mt-6 text-muted">{m.no_private_ideas()}</p>
      )}
    </Screen>
  );
}

type SavedProps = { ideas: PrivateIdea[]; people: string[]; translated: Translated[] };

function Saved({ ideas, people, translated }: SavedProps) {
  const [announcement, setAnnouncement] = useState("");
  const [view, change] = useView(PRIVATE_IDEAS, everything);
  const openHeading = useRef<HTMLHeadingElement>(null);

  const arranged = arrange(ideas.map(findable), view);
  const known = people.filter((name) => ideas.some(({ profileName }) => profileName === name));
  // Nothing may be left for this person by now.
  const person = arranged.isUseful && known.includes(view.person) ? view.person : "";
  const shown = new Set(
    [...arranged.shown]
      .map(({ idea }) => idea)
      .filter(({ profileName }) => !person || profileName === person),
  );

  const cards = (status: Status) => {
    const inside = arranged.ideas.map(({ idea }) => idea).filter((idea) => idea.status === status);
    const isEmpty = !inside.some((idea) => shown.has(idea));
    const list = (
      <ul className="mt-4 grid gap-4 lg:grid-cols-2">
        {inside.map((idea) => (
          // Hidden and not left out, because a question in it may still be open.
          <li
            key={idea.id}
            hidden={!shown.has(idea)}
            className="rounded-md bg-surface p-4 shadow-sheet sm:p-5"
          >
            <Card
              idea={idea}
              onGone={(text, card) => {
                setAnnouncement(text);
                (besides(card) ?? openHeading.current)?.focus();
              }}
            />
          </li>
        ))}
      </ul>
    );
    return { isEmpty, list };
  };
  const open = cards("open");
  const bought = cards("bought");
  const dismissed = cards("dismissed");
  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <Finder
        view={view}
        arranged={arranged}
        count={shown.size}
        isFiltered={arranged.isFiltered || person !== ""}
        sorts={SORTS}
        onChange={(changed) => change({ ...view, ...changed })}
        onShowAll={() => change({ ...everything, sort: view.sort, currency: view.currency })}
      >
        {known.length > 1 && (
          <Field label={m.person()}>
            {(control) => (
              <select
                {...control}
                value={person}
                onChange={(event) => change({ ...view, person: event.target.value })}
              >
                <option value="">{m.anyone()}</option>
                {known.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </Field>
        )}
      </Finder>
      <TranslatedNotice texts={translated} className="mt-3 -mb-4" />
      <h2 ref={openHeading} tabIndex={-1} className="mt-8 text-2xl font-extrabold">
        {m.open_ideas()}
      </h2>
      {open.isEmpty && <p className="mt-2 text-muted">{m.no_open_ideas()}</p>}
      {open.list}
      <Settled title={m.bought_ideas()} {...bought} />
      <Settled title={m.dismissed_ideas()} {...dismissed} />
    </>
  );
}

function Settled({ title, isEmpty, list }: { title: string; isEmpty: boolean; list: ReactNode }) {
  return (
    <section hidden={isEmpty}>
      <h2 className="mt-10 text-2xl font-extrabold">{title}</h2>
      {list}
    </section>
  );
}

/** The heading of the card after this one, or before it if this is the last. */
function besides(card: HTMLElement): HTMLElement | null {
  const items = [...card.closest("ul")!.children].filter((item) => !(item as HTMLElement).hidden);
  const index = items.indexOf(card.closest("li")!);
  const near = items[index + 1] ?? items[index - 1];
  return near?.querySelector("h3") ?? null;
}

type CardProps = {
  idea: PrivateIdea;
  /** The card is about to leave its place, and focus has to go somewhere. */
  onGone: (announcement: string, card: HTMLElement) => void;
};

function Card({ idea, onGone }: CardProps) {
  const setStatus = useMutation(api.owner.privateIdeas.setStatus);
  const removeIdea = useMutation(api.owner.privateIdeas.remove);
  const headingId = useId();
  const card = useRef<HTMLElement>(null);
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { name, text } = named(idea);
  const { details, price, date, picture, status, settledAt } = idea;

  async function run(action: () => Promise<null>, announcement: string) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      onGone(announcement, card.current!);
    } catch (error) {
      setBusy(false);
      if (asking) close();
      setProblem(refusalOf(error) === "conflict" ? m.changed_while_removing() : explain(error));
    }
  }
  const move = (to: Status, announcement: string) =>
    void run(() => setStatus({ ideaId: idea.id, status: to }), announcement);

  return (
    <article ref={card} aria-labelledby={headingId} className="flex h-full flex-col items-start">
      <div className="group relative flex w-full items-center gap-3">
        <Thumb idea={{ kind: "exact", picture }} className={picture ? "size-16 sm:size-20" : "size-12"} />
        {/* The price moves below the name if a picture leaves too little room beside it. */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="min-w-0 flex-1 basis-32">
            <h3 id={headingId} tabIndex={-1} className="text-xl font-extrabold long-words">
              <Link
                to={idea.id}
                className="decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0"
              >
                {name}
              </Link>
            </h3>
            <p className="text-muted">
              {m.for_person({ name: idea.profileName })}
              {date && ` · ${formatDate(date, regionalLocale())}`}
            </p>
          </div>
          {price && <PriceTag>{formatPrice(price, regionalLocale())}</PriceTag>}
        </div>
        <Icon name="next" className="size-5 text-accent" />
      </div>
      <div className="mt-2.5 mb-1 w-full empty:hidden">
        {settledAt !== null && (
          <p className="font-bold">
            {(status === "bought" ? m.bought_on : m.dismissed_on)({
              date: formatDay(settledAt, regionalLocale()),
            })}
          </p>
        )}
        {details && <p className="mt-1">{details}</p>}
        <Shops offers={idea.url ? [{ id: idea.id, url: idea.url, price: null }] : []} />
        {text && <p className="mt-1 whitespace-pre-line text-muted wrap-anywhere">{text}</p>}
        {idea.tags.length > 0 && (
          <p className="mt-1 text-muted">
            {m.tagged()} {idea.tags.join(", ")}
          </p>
        )}
      </div>
      {problem && <Notice>{problem}</Notice>}
      {asking ? (
        <Question
          question={m.delete_question()}
          consequence={m.delete_consequence()}
          yes={m.delete_yes()}
          busy={busy}
          onYes={() =>
            void run(
              () => removeIdea({ ideaId: idea.id, revision: idea.revision }),
              m.deleted({ title: name }),
            )
          }
          onNo={close}
        />
      ) : (
        <div className="-mx-2 mt-auto -mb-2 flex flex-wrap gap-x-2 pt-1">
          <Link
            to={`${idea.id}/copy`}
            aria-label={m.copy_idea({ title: name })}
            className={buttonStyle("quiet")}
          >
            {m.copy_to_list()}
          </Link>
          {status === "open" ? (
            <>
              <Button
                look="quiet"
                disabled={busy}
                aria-label={m.mark_bought_idea({ title: name })}
                onClick={() => move("bought", m.now_bought({ title: name }))}
              >
                {m.mark_bought()}
              </Button>
              <Button
                look="plain"
                disabled={busy}
                aria-label={m.dismiss_idea({ title: name })}
                onClick={() => move("dismissed", m.now_dismissed({ title: name }))}
              >
                {m.dismiss()}
              </Button>
            </>
          ) : (
            <>
              <Button
                look="quiet"
                disabled={busy}
                aria-label={m.reopen_idea({ title: name })}
                onClick={() => move("open", m.now_open({ title: name }))}
              >
                {m.reopen()}
              </Button>
              <Button
                ref={opener}
                look="plain"
                disabled={busy}
                aria-label={m.delete_idea({ title: name })}
                onClick={ask}
              >
                {m.delete()}
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
