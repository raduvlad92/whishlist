import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { nextOccasion } from "../../shared/lists.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { today } from "./dates.ts";
import { Choice } from "./FormParts.tsx";
import { Missing, type OwnList } from "./ListPage.tsx";
import { useLook } from "./Look.tsx";
import { Loading, Notice, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";

/** Starts a new list from an old one, usually for the same occasion a year later. */
export function CopyListPage() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  useLook(list?.theme);
  if (list === undefined) return <Loading />;
  return list ? <CopyListForm list={list} /> : <Missing />;
}

function CopyListForm({ list }: { list: OwnList }) {
  const navigate = useNavigate();
  const copy = useMutation(api.owner.lists.copy);
  const [draftKey] = useState(() => crypto.randomUUID());
  const [title, setTitle] = useState(list.title);
  const [date, setDate] = useState(() =>
    list.occasionDate ? nextOccasion(list.occasionDate, today()) : "",
  );
  // What to leave out, because we cannot know what is no longer wanted, and must not guess.
  const [left, setLeft] = useState<string[]>([]);
  const chosen = list.wishes.map(({ id }): string => id).filter((id) => !left.includes(id));

  const titleProblem = title.trim() ? undefined : m.title_missing();
  const { form, submit, showErrors, saving, problem } = useForm(!titleProblem, async () => {
    const occasionDate = date || null;
    const id = await copy({ listId: list.id, draftKey, title, occasionDate, wishIds: chosen });
    void navigate(`/lists/${id}`);
  });

  return (
    <Screen
      title={m.copy_list()}
      intro={m.copy_list_intro()}
      back={{ to: `/lists/${list.id}`, label: list.title }}
    >
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <Field label={m.list_title()} error={showErrors ? titleProblem : undefined}>
          {(control) => (
            <input
              {...control}
              value={title}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <Field label={m.occasion_date()}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          )}
        </Field>
        {list.wishes.length > 0 && (
          <fieldset>
            <legend className="font-bold">{m.copy_list_ideas()}</legend>
            <p className="text-muted">{m.copy_list_ideas_hint()}</p>
            <div className="-ml-2 flex flex-wrap">
              <Button look="quiet" onClick={() => setLeft([])}>
                {m.select_all()}
              </Button>
              <Button look="quiet" onClick={() => setLeft(list.wishes.map(({ id }) => id))}>
                {m.select_none()}
              </Button>
            </div>
            <div className="mt-1 divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet">
              {list.wishes.map((wish) => {
                const labels = wish.options.map(({ label }) => label).filter(Boolean);
                return (
                  <Choice
                    key={wish.id}
                    type="checkbox"
                    isFlat
                    title={wish.title}
                    hint={labels.join(", ") || undefined}
                    checked={!left.includes(wish.id)}
                    onChange={() =>
                      setLeft(
                        left.includes(wish.id)
                          ? left.filter((id) => id !== wish.id)
                          : [...left, wish.id],
                      )
                    }
                  />
                );
              })}
            </div>
          </fieldset>
        )}
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}>
            {saving ? m.saving() : m.copy_list_save()}
          </Button>
          <Link to={`/lists/${list.id}`} className={buttonStyle("secondary")}>
            {m.cancel()}
          </Link>
        </div>
      </form>
    </Screen>
  );
}
