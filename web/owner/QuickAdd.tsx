import { useMutation } from "convex/react";
import { type KeyboardEvent, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { readPaste, titleFromLink } from "../../shared/paste.ts";
import { firstWishes, pastedText } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { amountOf } from "../ui/words.ts";
import { hasEnded, lacksPrice, type OwnLink, shownPart, useShowing } from "./Links.tsx";
import { useKept } from "./kept.ts";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { decideAbout, newIdeas, startWith } from "./newIdeas.ts";
import { explain, explainRoom } from "./refusals.ts";
import { Notice } from "./Screen.tsx";

type Props = {
  list: OwnList;
  links: OwnLink[];
  /** An active filter could hide exactly what was just added. */
  onAdded: () => void;
};

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** What is known about the first idea, for the page with everything else about it. */
function startOf(text: string): { title?: string; url?: string } {
  const [first] = readPaste(text);
  if (!first?.url) return { title: linesOf(text)[0]?.slice(0, 120) ?? "" };
  // The shop knows its name better than its address does.
  const isOwn = first.title !== titleFromLink(first.url);
  return { url: first.url, title: isOwn ? first.title : "" };
}

const justNamed = (title: string) => ({
  kind: "exact" as const,
  title,
  note: null,
  mostWanted: false,
  terms: [],
  tags: [],
  options: [{ id: null, label: "", price: null, offers: [] }],
});

/**
 * One field for whatever the organiser has: a name, several of them, or links to shops. It stays
 * ready for the next one, because ideas rarely come alone.
 */
export function QuickAdd({ list, links, onAdded }: Props) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.wishes.add);
  const start = useMutation(api.owner.imports.start);
  const field = useRef<HTMLTextAreaElement>(null);
  const { value: text, change, restart } = useKept(`quick ${list.id}`, () => "");
  const setText = (typed: string) => (typed ? change(typed) : restart());
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);

  /** What some link already shows needs no more attention. */
  const settle = () => {
    startWith(list);
    const isShown = (wish: OwnWish) => links.some((link) => shownPart(link, wish) === "all");
    decideAbout(list, list.wishes.filter(isShown));
  };
  useState(settle);

  const titles = linesOf(text);
  const room = explainRoom("wishesPerList", list.wishes.length);
  async function save() {
    if (saving) return;
    setProblem(null);
    if (titles.length === 0) return void field.current?.focus();
    const pasted = readPaste(text);
    const hasLinks = pasted.some(({ url }) => url);
    if (hasLinks && pasted.length === 1 && !room) {
      restart();
      return void navigate("wishes/new", { state: startOf(text) });
    }
    if (hasLinks ? !pastedText.safeParse(text).success : !firstWishes.safeParse(titles).success) {
      return setProblem(hasLinks ? m.paste_too_long() : m.ideas_too_long());
    }
    setSaving(true);
    try {
      if (hasLinks) {
        // Shops say little about what they sell in a link, so these get looked at first.
        const batchId = await start({ listId: list.id, draftKey: crypto.randomUUID(), text });
        restart();
        return void navigate(`paste/${batchId}`);
      }
      settle();
      for (const [index, title] of titles.entries()) {
        const id = await add({ listId: list.id, wish: justNamed(title) });
        setAdded((ids) => (index === 0 ? [id] : [...ids, id]));
        // Whatever is left if the next one fails.
        setText(titles.slice(index + 1).join("\n"));
      }
      onAdded();
      field.current?.focus();
    } catch (error) {
      setProblem(explain(error));
    }
    setSaving(false);
  }

  return (
    <div className="mt-3">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <Field label={m.quick_add()} hint={room ?? undefined} className="flex-1 basis-44">
            {(control) => (
              <textarea
                {...control}
                ref={field}
                rows={Math.min(6, text.split("\n").length)}
                value={text}
                autoComplete="off"
                className="max-h-44 resize-none"
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event: KeyboardEvent) => {
                  // Shift and Enter starts another line. Some languages use Enter to finish a
                  // character.
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
                    return;
                  }
                  event.preventDefault();
                  if (!event.repeat) void save();
                }}
              />
            )}
          </Field>
          <Button type="submit" className="min-h-14" disabled={saving}>
            <Icon name="plus" />
            {m.add()}
          </Button>
        </div>
        <Link
          to="wishes/new"
          state={startOf(text)}
          className={buttonStyle("quiet", "mt-1 -ml-2")}
          // What was typed goes along. Whatever comes after the first line waits here.
          onClick={() => setText(titles.slice(1).join("\n"))}
        >
          {m.add_with_details()}
        </Link>
      </form>
      <Added wishes={list.wishes.filter((wish) => added.includes(wish.id))} />
      <NewIdeas wishes={newIdeas(list)} links={links} />
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}

/** Says that it worked, and leads to everything else about a single idea. */
function Added({ wishes }: { wishes: OwnWish[] }) {
  const last = wishes.at(-1);
  const isOne = wishes.length === 1;
  return (
    <div
      className={last ? "mt-3 flex flex-wrap items-center gap-x-2 border-t border-line pt-2" : ""}
    >
      <p role="status" className="font-bold wrap-anywhere">
        {last &&
          (isOne ? m.idea_added({ title: last.title }) : m.ideas_added({ count: wishes.length }))}
      </p>
      {last && isOne && (
        <Link to={`wishes/${last.id}`} className={buttonStyle("quiet", "-ml-2")}>
          {m.idea_added_details()}
        </Link>
      )}
    </div>
  );
}

/** More links than this are only shown when asked for. The newest come first. */
const FEW = 3;

type NewProps = {
  /** Everything that came to the list during this visit, and that nobody decided about yet. */
  wishes: OwnWish[];
  links: OwnLink[];
};

/** Not every link shows new ideas by itself, so this offers to put them there together. */
function NewIdeas({ wishes, links }: NewProps) {
  const { problem, change } = useShowing();
  const [showsAll, setShowsAll] = useState(false);
  const working = links.filter((link) => !hasEnded(link));
  /** Without what costs too much for the link. A contribution then has to be shown by itself. */
  const fitting = (link: OwnLink) =>
    wishes.filter(
      (wish) =>
        shownPart(link, wish) !== "unfit" &&
        !(link.cap && wish.kind === "contribution" && wishes.length > 1),
    );
  /** Where the ideas are by themselves, nobody has to decide about the others right now. */
  const following = working.filter((link) => link.follows && fitting(link).length > 0);
  const few = (following.length > 0 ? following : working).slice(0, FEW);
  return (
    <>
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <p role="status" className="wrap-anywhere">
        {working.length > 0 && newsAbout(wishes, working)}
      </p>
      {wishes.length > 0 && working.length > 0 && (
        <ul className="mt-2 flex flex-wrap items-center gap-2">
          {(showsAll ? working : few).map((link) => {
            const name = { link: link.label };
            const possible = fitting(link);
            if (possible.length === 0) {
              return (
                <li key={link.id} className="text-muted wrap-anywhere">
                  {wishes.every((wish) => lacksPrice(link, wish))
                    ? m.unpriced_in(name)
                    : m.unfit_in({ ...name, amount: amountOf(link.cap!) })}
                </li>
              );
            }
            const isShown = possible.every((wish) => shownPart(link, wish) === "all");
            return (
              <li key={link.id} className="flex flex-wrap items-center">
                {isShown && (
                  <span className="flex items-center gap-1.5 font-bold wrap-anywhere">
                    <Icon name="check" className="size-4 text-accent" />
                    {m.shown_in(name)}
                  </span>
                )}
                {/* The same button before and after, so that it keeps the focus. */}
                <Button
                  look={isShown ? "plain" : "choice"}
                  aria-label={isShown ? m.hide_in(name) : undefined}
                  onClick={() => change(link, possible, !isShown)}
                >
                  {isShown
                    ? m.hide()
                    : wishes.length > 1
                      ? m.show_these_in({ ...name, count: possible.length })
                      : m.show_in(name)}
                </Button>
              </li>
            );
          })}
          {working.length > few.length && !showsAll && (
            <li>
              <Button look="quiet" onClick={() => setShowsAll(true)}>
                {m.all_links({ count: working.length })}
              </Button>
            </li>
          )}
        </ul>
      )}
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}

function newsAbout(wishes: OwnWish[], links: OwnLink[]): string {
  const isInAny = (wish: OwnWish, parts: string[]) =>
    links.some((link) => parts.includes(shownPart(link, wish)));
  const hidden = wishes.filter((wish) => !isInAny(wish, ["part", "all"]));
  if (hidden.length > 0) {
    const titles = hidden.map(({ title }) => title).join(", ");
    return m.new_ideas_hidden({ titles });
  }
  const partly = wishes.find((wish) => !isInAny(wish, ["all"]));
  return partly ? m.new_idea_partly({ title: partly.title }) : "";
}
