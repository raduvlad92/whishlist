import { useMutation, useQuery } from "convex/react";
import { useId, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { type Kind, TERMS } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Field } from "../ui/Field.tsx";
import { More } from "../ui/More.tsx";
import { Choice, CurrencyField, FormFooter } from "./FormParts.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { OptionEditor } from "./OptionEditor.tsx";
import type { Copied } from "./privateIdea.ts";
import { Loading, Screen } from "./Screen.tsx";
import { TagsField } from "./TagsField.tsx";
import { TermField } from "./TermField.tsx";
import { useForm } from "./useForm.ts";
import { forgetView } from "./views.ts";
import { fieldsFrom, fieldsOf, readFields, type WishFields, withKind } from "./wishForm.ts";

/** Adds an idea, or edits the one that the address names. */
export function WishPage() {
  const { listId, wishId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  if (list === undefined) return <Loading />;
  if (list === null) return <Missing />;
  if (!wishId) return <WishEditor list={list} wish={null} />;
  const wish = list.wishes.find(({ id }) => id === wishId);
  return wish ? <WishEditor list={list} wish={wish} /> : <Missing />;
}

function WishEditor({ list, wish }: { list: OwnList; wish: OwnWish | null }) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.wishes.add);
  const update = useMutation(api.owner.wishes.update);
  /** What CopyPage took from a private idea. */
  const { state } = useLocation() as { state: { copied?: Copied } | null };
  const copied = (!wish && state?.copied) || null;
  const [fields, setFields] = useState(() =>
    copied ? fieldsFrom(copied, list.currency) : fieldsOf(wish, list.currency),
  );
  const [revision, setRevision] = useState(wish?.revision ?? 0);
  const change = (changed: Partial<WishFields>) => setFields({ ...fields, ...changed });

  const { wish: input, errors } = readFields(fields);
  const { form, submit, showErrors, dismissConflict, ...status } = useForm(
    input !== null,
    async () => {
      if (!input) return;
      if (wish) {
        // Saving again after being told about a conflict means "use mine".
        const base = status.conflict ? wish.revision : revision;
        await update({ wishId: wish.id, revision: base, wish: input });
      } else {
        await add({ listId: list.id, wish: input });
        forgetView(list.id);
      }
      void navigate(`/lists/${list.id}`);
    },
  );
  const reload = () => {
    setFields(fieldsOf(wish, list.currency));
    setRevision(wish?.revision ?? 0);
    dismissConflict();
  };

  const locked = wish?.kindLocked ?? false;
  return (
    <Screen
      title={copied ? m.copy_review_title() : wish ? m.edit_idea_title() : m.add_idea()}
      intro={copied && m.copy_review_intro({ list: list.title })}
      back={{ to: `/lists/${list.id}`, label: list.title }}
    >
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <Field label={m.idea_title()} error={showErrors ? errors.title : undefined}>
          {(control) => (
            <input
              {...control}
              value={fields.title}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => change({ title: event.target.value })}
            />
          )}
        </Field>
        <KindField
          value={fields.kind}
          locked={locked}
          onChange={(kind) => setFields(withKind(fields, kind))}
        />
        {TERMS[fields.kind].map((name) => (
          <TermField
            key={name}
            name={name}
            value={fields.terms[name]}
            error={name === "must" && showErrors ? errors.must : undefined}
            onChange={(text) => change({ terms: { ...fields.terms, [name]: text } })}
          />
        ))}
        <OptionEditor fields={fields} errors={showErrors ? errors : null} onChange={change} />
        {locked && <p className="text-muted">{m.new_stay_private()}</p>}
        <Field label={m.note()} hint={m.note_hint()}>
          {(control) => (
            <textarea
              {...control}
              rows={3}
              maxLength={1000}
              value={fields.note}
              onChange={(event) => change({ note: event.target.value })}
            />
          )}
        </Field>
        <Choice
          type="checkbox"
          title={m.most_wanted()}
          hint={m.most_wanted_hint()}
          checked={fields.mostWanted}
          onChange={() => change({ mostWanted: !fields.mostWanted })}
        />
        <More
          title={m.more_settings()}
          startsOpen={fields.tags !== "" || fields.currency !== list.currency}
          hasProblem={showErrors && errors.tags !== undefined}
        >
          <TagsField
            value={fields.tags}
            known={list.wishes.flatMap(({ tags }) => tags)}
            error={showErrors ? errors.tags : undefined}
            onChange={(tags) => change({ tags })}
          />
          <CurrencyField value={fields.currency} onChange={(currency) => change({ currency })} />
        </More>
        <FormFooter
          {...status}
          onReload={reload}
          back={copied ? "/private" : `/lists/${list.id}`}
        />
      </form>
    </Screen>
  );
}

function KindField(props: { value: Kind; locked: boolean; onChange: (kind: Kind) => void }) {
  const kinds = [
    { kind: "exact", name: m.exact(), hint: m.exact_hint() },
    { kind: "any_one", name: m.any_one(), hint: m.any_one_hint() },
    { kind: "similar", name: m.similar(), hint: m.similar_hint() },
    { kind: "surprise", name: m.surprise(), hint: m.surprise_hint() },
    { kind: "experience", name: m.experience(), hint: m.experience_hint() },
  ] as const;
  const hintId = useId();
  return (
    <fieldset disabled={props.locked} aria-describedby={hintId}>
      <legend className="font-bold">{m.kind_question()}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {kinds.map(({ kind, name }) => (
          <label
            key={kind}
            className="flex min-h-11 cursor-pointer items-center rounded-md border-2 border-edge bg-surface px-3.5 font-bold hover:border-accent has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-[:disabled:not(:checked)]:opacity-50"
          >
            <input
              type="radio"
              name="kind"
              className="sr-only"
              checked={props.value === kind}
              onChange={() => props.onChange(kind)}
            />
            {name}
          </label>
        ))}
      </div>
      {/* Only about the chosen one. All five at once were more to read than the rest of the form. */}
      <p id={hintId} aria-live="polite" className="mt-2 text-muted">
        {props.locked ? m.kind_locked() : kinds.find(({ kind }) => kind === props.value)!.hint}
      </p>
    </fieldset>
  );
}
