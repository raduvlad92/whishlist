import { useMutation } from "convex/react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { readPaste } from "../../shared/paste.ts";
import { firstWishes, pastedText } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { inputStyle } from "../ui/Field.tsx";
import type { OwnList } from "./ListPage.tsx";
import { explain } from "./refusals.ts";
import { Notice } from "./Screen.tsx";

type Props = {
  list: OwnList;
  isShared: boolean;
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
export function QuickAdd({ list, isShared, onAdded }: Props) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.wishes.add);
  const start = useMutation(api.owner.imports.start);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<{ id: string; title: string } | null>(null);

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
      for (const [index, title] of titles.entries()) {
        setAdded({ id: await add({ listId: list.id, wish: justNamed(title) }), title });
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
    <form
      noValidate
      className="mt-3 rounded-md bg-tint p-4"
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
      <div className="mt-2 flex items-start gap-3">
        <textarea
          ref={field}
          id={id}
          aria-describedby={`${id}-hint`}
          rows={Math.min(6, text.split("\n").length)}
          value={text}
          autoComplete="off"
          className={`${inputStyle} min-w-0 flex-1 resize-none`}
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
      <div role="status">
        {added && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2">
            <p className="wrap-anywhere">
              <span className="font-bold">{m.idea_added({ title: added.title })}</span>
              {isShared && ` ${m.idea_added_private()}`}
            </p>
            <Link to={`wishes/${added.id}`} className={buttonStyle("quiet", "-ml-2")}>
              {m.idea_added_details()}
            </Link>
          </div>
        )}
      </div>
      {problem && <Notice>{problem}</Notice>}
    </form>
  );
}
