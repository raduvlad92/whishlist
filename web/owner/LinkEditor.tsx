import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { formatPrice } from "../../shared/money.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Field } from "../ui/Field.tsx";
import { Options } from "../ui/Options.tsx";
import { Choice } from "./FormParts.tsx";
import type { OwnShare } from "./LinkPage.tsx";
import type { Role } from "./Links.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { Loading, Notice, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";

/** Creates a link, or changes what the one in the address shows. */
export function LinkEditor() {
  const { listId, shareId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const share = useQuery(api.owner.shares.get, shareId ? { shareId } : "skip");
  if (list === undefined || (shareId && share === undefined)) return <Loading />;
  if (list === null) return <Missing />;
  if (!shareId) return <Editor list={list} share={null} />;
  if (share?.listId !== list.id || share.state !== "active") return <Missing />;
  return <Editor list={list} share={share} />;
}

type Fields = { label: string; role: Role; selection: Selection };

type StepProps = {
  list: OwnList;
  share: OwnShare | null;
  fields: Fields;
  /** The selected ideas and options as they are right now. */
  shown: OwnWish[];
};

/**
 * Two steps, choosing and previewing. The second one has its own address, so that Back returns to
 * the choices instead of losing them.
 */
function Editor({ list, share }: { list: OwnList; share: OwnShare | null }) {
  const [draftKey] = useState(() => crypto.randomUUID());
  const [fields, setFields] = useState<Fields>(
    // Nothing is selected at first. Sharing is always a choice.
    () => share ?? { label: "", role: "guest", selection: {} },
  );
  const [search] = useSearchParams();
  const shown = selectedWishes(list.wishes, fields.selection);
  const step = { list, share, fields, shown };
  // After a reload the choices are gone, so there is nothing to preview.
  return search.has("preview") && fields.label.trim() && shown.length > 0 ? (
    <Preview {...step} draftKey={draftKey} />
  ) : (
    <Choices {...step} onChange={(changed) => setFields({ ...fields, ...changed })} />
  );
}

function Choices({
  list,
  share,
  fields,
  shown,
  onChange,
}: StepProps & { onChange: (changed: Partial<Fields>) => void }) {
  const [, setSearch] = useSearchParams();
  const errors = {
    label: fields.label.trim() ? undefined : m.link_label_missing(),
    selection: shown.length > 0 ? undefined : m.selection_missing(),
  };
  const { form, submit, showErrors } = useForm(!errors.label && !errors.selection, async () =>
    setSearch({ preview: "" }),
  );
  const { selection } = fields;
  const select = (wishId: string, optionIds: string[]) =>
    onChange({ selection: { ...selection, [wishId]: optionIds } });
  const everything = Object.fromEntries(
    list.wishes.map(({ id, options }) => [id, options.map((option) => option.id)]),
  );
  const problem = showErrors ? errors.selection : undefined;

  return (
    <Screen title={share ? m.change_link() : m.create_link()}>
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <Field
          label={m.link_label()}
          hint={m.link_label_hint()}
          error={showErrors ? errors.label : undefined}
        >
          {(control) => (
            <input
              {...control}
              value={fields.label}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => onChange({ label: event.target.value })}
            />
          )}
        </Field>
        {!share && (
          <fieldset>
            <legend className="font-semibold">{m.audience_question()}</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              <Choice
                type="radio"
                name="role"
                title={m.givers()}
                hint={m.givers_hint()}
                checked={fields.role === "guest"}
                onChange={() => onChange({ role: "guest" })}
              />
              <Choice
                type="radio"
                name="role"
                title={list.profileName}
                hint={m.recipient_hint()}
                checked={fields.role === "recipient"}
                onChange={() => onChange({ role: "recipient" })}
              />
            </div>
          </fieldset>
        )}
        <fieldset aria-describedby={problem && "selection-error"}>
          <legend className="font-semibold">{m.selection_question()}</legend>
          <p className="text-sm text-muted">{m.selection_hint()}</p>
          <Button
            look="quiet"
            className="-ml-2"
            onClick={() => onChange({ selection: everything })}
          >
            {m.select_all()}
          </Button>
          <ul className="grid gap-3">
            {list.wishes.map((wish) => (
              <li key={wish.id}>
                <WishChoice
                  wish={wish}
                  selected={selection[wish.id] ?? []}
                  invalid={problem !== undefined}
                  onSelect={(optionIds) => select(wish.id, optionIds)}
                />
              </li>
            ))}
          </ul>
          {problem && (
            <p id="selection-error" className="mt-1 text-sm font-medium text-danger">
              {problem}
            </p>
          )}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{m.preview()}</Button>
          <Link
            to={share ? `/lists/${list.id}/links/${share.id}` : `/lists/${list.id}`}
            className={buttonStyle("secondary")}
          >
            {m.cancel()}
          </Link>
        </div>
      </form>
    </Screen>
  );
}

type WishChoiceProps = {
  wish: OwnWish;
  selected: string[];
  invalid: boolean;
  onSelect: (optionIds: string[]) => void;
};

/** One idea to tick, or one box for each of its options if there are several. */
function WishChoice({ wish, selected, invalid, onSelect }: WishChoiceProps) {
  const boxes = wish.options.map(({ id, label, price }) => {
    const amount = price && formatPrice(price, getLocale());
    const details = [label, amount].filter(Boolean).join(" · ");
    const alone = wish.options.length === 1;
    return (
      <Choice
        key={id}
        type="checkbox"
        title={alone ? wish.title : label}
        hint={(alone ? details : amount) || undefined}
        checked={selected.includes(id)}
        invalid={invalid}
        onChange={() =>
          onSelect(selected.includes(id) ? selected.filter((o) => o !== id) : [...selected, id])
        }
      />
    );
  });
  if (boxes.length === 1) return boxes[0];
  return (
    <fieldset className="rounded-2xl border border-line p-4">
      <legend className="float-left mb-2 font-medium">{wish.title}</legend>
      <div className="clear-both grid gap-2 sm:grid-cols-2">{boxes}</div>
    </fieldset>
  );
}

function Preview({ list, share, fields, shown, draftKey }: StepProps & { draftKey: string }) {
  const navigate = useNavigate();
  const publish = useAction(api.owner.shares.publish);
  const update = useMutation(api.owner.shares.update);
  const { submit, saving, problem, conflict } = useForm(true, async () => {
    // Versions of what is on screen right now. If anything changed since, the server refuses.
    const wishes = shown.map(({ id, revision, options }) => ({
      wishId: id,
      revision,
      optionIds: options.map((option) => option.id),
    }));
    const approval = { label: fields.label, listRevision: list.revision, wishes };
    const shareId = share
      ? (await update({ shareId: share.id, ...approval }), share.id)
      : await publish({ listId: list.id, draftKey, role: fields.role, ...approval });
    void navigate(`/lists/${list.id}/links/${shareId}`, { replace: true });
  });

  return (
    <Screen key="preview" title={m.preview_title()} intro={m.preview_intro()}>
      <div className="mt-6 rounded-3xl border-2 border-dashed border-muted p-4 sm:p-6">
        <h2 className="text-3xl font-bold text-balance">{list.title}</h2>
        <div className="mt-6 grid gap-4">
          {shown.map(({ id, title, note, options }) => (
            <Card key={id} title={title} note={note} level={3}>
              <Options
                options={options}
                // Always as if nothing had been chosen, because the real state would spoil it.
                action={
                  fields.role === "guest" ? () => <Button disabled>{m.choose()}</Button> : undefined
                }
              />
            </Card>
          ))}
        </div>
      </div>
      <form onSubmit={submit}>
        {problem && <Notice>{problem}</Notice>}
        {conflict && <Notice>{m.preview_outdated()}</Notice>}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}>
            {saving ? m.saving() : share ? m.save() : m.create_link()}
          </Button>
          <Button look="secondary" disabled={saving} onClick={() => void navigate(-1)}>
            {m.back_to_choices()}
          </Button>
        </div>
      </form>
    </Screen>
  );
}
