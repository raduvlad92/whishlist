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
import { hasEnded, type OwnLink, shownPart, useShowing } from "./Links.tsx";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { explain } from "./refusals.ts";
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
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);

  async function save() {
    const titles = linesOf(text);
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
        return void navigate(`paste/${batchId}`);
      }
      const ids: string[] = [];
      for (const [index, title] of titles.entries()) {
        ids.push(await add({ listId: list.id, wish: justNamed(title) }));
        setAdded([...ids]);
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
          {m.quick_add_hint()}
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
      </form>
      <Added wishes={list.wishes.filter((wish) => added.includes(wish.id))} links={links} />
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}

/** More links than this are only shown when asked for. The newest come first. */
const FEW = 3;

/** What was just added, and the two things people most often want to do with it next. */
function Added({ wishes, links }: { wishes: OwnWish[]; links: OwnLink[] }) {
  const { busy, problem, change } = useShowing();
  const [showsAll, setShowsAll] = useState(false);
  const working = links.filter((link) => !hasEnded(link));
  const [first] = wishes;
  const last = wishes.at(-1);
  const isShownBy = (link: OwnLink) => wishes.every((wish) => shownPart(link, wish) === "all");
  const isHidden = working.length > 0 && !working.some(isShownBy);
  return (
    <>
      {/* Always there, because screen readers only notice changes to a region they already know. */}
      <p role="status" className="wrap-anywhere">
        {last && (
          <span className="mt-3 block">
            <span className="font-bold">
              {wishes.length > 1
                ? m.ideas_added({ count: wishes.length })
                : m.idea_added({ title: last.title })}
            </span>
            {isHidden && ` ${m.idea_added_private()}`}
          </span>
        )}
      </p>
      {first && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {working.slice(0, showsAll ? working.length : FEW).map((link) => {
            const isShown = isShownBy(link);
            return (
              <Button
                key={link.id}
                look="choice"
                className="aria-pressed:bg-accent aria-pressed:text-on-accent"
                aria-pressed={isShown}
                disabled={busy}
                onClick={() => void change(link, wishes, !isShown)}
              >
                {isShown && <Icon name="check" className="size-4" />}
                {m.show_in({ link: link.label })}
              </Button>
            );
          })}
          {working.length > FEW && !showsAll && (
            <Button look="quiet" onClick={() => setShowsAll(true)}>
              {m.all_links({ count: working.length })}
            </Button>
          )}
          {wishes.length === 1 && (
            <Link to={`wishes/${first.id}`} className={buttonStyle("quiet", "first:-ml-2")}>
              {m.idea_added_details()}
            </Link>
          )}
        </div>
      )}
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}
