import { useMutation } from "convex/react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { readPaste } from "../../shared/paste.ts";
import { firstWishes, pastedText } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { inputStyle } from "../ui/Field.tsx";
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
  const id = useId();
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
    const hasLinks = readPaste(text).some(({ url }) => url);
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
    <div className="mt-3 rounded-md bg-tint p-4">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label htmlFor={id} className="font-bold">
          {m.quick_add()}
        </label>
        <p id={`${id}-hint`} className="text-muted">
          {room ?? m.quick_add_hint()}
        </p>
        <div className="mt-2 flex flex-wrap items-start gap-x-3 gap-y-2">
          <textarea
            ref={field}
            id={id}
            aria-describedby={`${id}-hint`}
            rows={Math.min(6, text.split("\n").length)}
            value={text}
            autoComplete="off"
            className={`${inputStyle} field-sizing-content max-h-44 min-w-0 flex-1 basis-44 resize-none`}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event: KeyboardEvent) => {
              // Shift and Enter starts another line. Some languages use Enter to finish a character.
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) void save();
            }}
          />
          <Button type="submit" disabled={saving}>
            {m.add()}
          </Button>
        </div>
        <Link
          to="wishes/new"
          state={{ title: titles[0]?.slice(0, 120) }}
          className={buttonStyle("quiet", "mt-1 -mb-1 -ml-2")}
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

/** Links never show new ideas by themselves, so this offers to put them there together. */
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
  return (
    <>
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <p role="status" className="wrap-anywhere">
        {working.length > 0 && newsAbout(wishes, working)}
      </p>
      {wishes.length > 0 && working.length > 0 && (
        <ul className="mt-2 flex flex-wrap items-center gap-2">
          {working.slice(0, showsAll ? working.length : FEW).map((link) => {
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
          {working.length > FEW && !showsAll && (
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
    return m.new_ideas_hidden({ count: hidden.length, titles });
  }
  const partly = wishes.find((wish) => !isInAny(wish, ["all"]));
  return partly ? m.new_idea_partly({ title: partly.title }) : "";
}
