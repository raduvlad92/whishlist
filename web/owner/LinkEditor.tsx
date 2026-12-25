import { useAction, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { publicKind } from "../../shared/kinds.ts";
import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { formatPrice } from "../../shared/money.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Card } from "../ui/Card.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Field } from "../ui/Field.tsx";
import { Greeting } from "../ui/Greeting.tsx";
import { languageNames } from "../ui/language.ts";
import { Options, PriceSource } from "../ui/Options.tsx";
import { Terms } from "../ui/Terms.tsx";
import { chooseText, kindText, priceText } from "../ui/words.ts";
import { endOf, lastDayBefore, today } from "./dates.ts";
import { Choice } from "./FormParts.tsx";
import type { OwnShare } from "./LinkPage.tsx";
import { hasEnded, languageOf, type Role, worksUntil } from "./Links.tsx";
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

type Fields = {
  label: string;
  role: Role;
  greeting: string;
  expiresAt: number | null;
  language: Language | null;
  selection: Selection;
};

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
    () =>
      share
        ? { ...share, greeting: share.greeting ?? "" }
        : // Nothing is selected at first. Sharing is always a choice.
          {
            label: "",
            role: "guest",
            greeting: "",
            expiresAt: null,
            language: null,
            selection: [],
          },
  );
  const [search] = useSearchParams();
  const shown = selectedWishes(list.wishes, fields.selection);
  const step = { list, share, fields, shown };
  // After a reload the choices are gone, so there is nothing to preview.
  const complete = fields.label.trim() && shown.length > 0 && !hasEnded(fields);
  return search.has("preview") && complete ? (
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
    expiresAt: hasEnded(fields) ? m.link_expiry_past() : undefined,
    selection: shown.length > 0 ? undefined : m.selection_missing(),
  };
  const { form, submit, showErrors } = useForm(
    !errors.label && !errors.expiresAt && !errors.selection,
    async () => setSearch({ preview: "" }),
  );
  const { selection } = fields;
  const select = (ids: string[], chosen: boolean) => {
    const others = selection.filter((id) => !ids.includes(id));
    onChange({ selection: chosen ? [...others, ...ids] : others });
  };
  const everything = list.wishes.flatMap(({ options }) => options.flatMap(withShops));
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
        <Field label={m.greeting()} hint={m.greeting_hint()}>
          {(control) => (
            <textarea
              {...control}
              rows={2}
              value={fields.greeting}
              maxLength={LIMITS.greetingLength}
              onChange={(event) => onChange({ greeting: event.target.value })}
            />
          )}
        </Field>
        <Field
          label={m.link_expiry()}
          hint={m.link_expiry_hint()}
          error={showErrors ? errors.expiresAt : undefined}
        >
          {(control) => (
            <input
              {...control}
              type="date"
              min={today()}
              value={fields.expiresAt === null ? "" : lastDayBefore(fields.expiresAt)}
              onChange={({ target: { value } }) =>
                onChange({ expiresAt: value ? endOf(value) : null })
              }
            />
          )}
        </Field>
        <Field label={m.link_language()} hint={m.link_language_hint()}>
          {(control) => (
            <select
              {...control}
              value={fields.language ?? ""}
              onChange={({ target: { value } }) =>
                onChange({ language: (value as Language) || null })
              }
            >
              <option value="">{m.link_language_auto()}</option>
              {LANGUAGES.map((language) => (
                <option key={language} value={language} lang={language}>
                  {languageNames[language]}
                </option>
              ))}
            </select>
          )}
        </Field>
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
                  selection={selection}
                  invalid={problem !== undefined}
                  onSelect={select}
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
  selection: Selection;
  invalid: boolean;
  onSelect: (ids: string[], chosen: boolean) => void;
};

/** Selecting an option also selects its shop links, which can then be left out one by one. */
const withShops = ({ id, offers }: OwnWish["options"][number]) => [id, ...offers.map((o) => o.id)];

/** One idea to tick, or one box for each of its options if there are several. */
function WishChoice({ wish, selection, invalid, onSelect }: WishChoiceProps) {
  const boxes = wish.options.map((option) => {
    const { id, label, price, offers } = option;
    const selected = selection.includes(id);
    const amount = price && priceText(wish.kind, price);
    const alone = wish.options.length === 1;
    const details = [kindText(wish.kind), label, amount].filter(Boolean).join(" · ");
    return (
      <div key={id}>
        <Choice
          type="checkbox"
          title={alone ? wish.title : label}
          hint={(alone ? details : amount) || undefined}
          checked={selected}
          invalid={invalid}
          onChange={() => onSelect(withShops(option), !selected)}
        />
        {selected && offers.length > 0 && (
          <fieldset className="mt-2 pl-4">
            <legend className="text-sm text-muted">{wish.kind === "experience" ? m.websites_to_show() : m.shops_to_show()}</legend>
            <div className="mt-1 grid gap-2">
              {offers.map((offer) => (
                <Choice
                  key={offer.id}
                  type="checkbox"
                  title={shopHost(offer.url)}
                  hint={(offer.price && formatPrice(offer.price, getLocale())) || undefined}
                  checked={selection.includes(offer.id)}
                  onChange={() => onSelect([offer.id], !selection.includes(offer.id))}
                />
              ))}
            </div>
          </fieldset>
        )}
      </div>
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
      offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
    }));
    const { label, greeting, expiresAt, language } = fields;
    const details = { label, greeting, expiresAt, language };
    const approval = { ...details, listRevision: list.revision, wishes };
    const shareId = share
      ? (await update({ shareId: share.id, ...approval }), share.id)
      : await publish({ listId: list.id, draftKey, role: fields.role, ...approval });
    void navigate(`/lists/${list.id}/links/${shareId}`, { replace: true });
  });

  return (
    <Screen key="preview" title={m.preview_title()} intro={m.preview_intro()}>
      <div
        data-theme={list.theme}
        className="mt-6 rounded-3xl border-2 border-dashed border-muted bg-canvas p-4 text-ink sm:p-6"
      >
        <Cover theme={list.theme} />
        <h2 className="mt-6 text-3xl font-bold text-balance">{list.title}</h2>
        <Greeting>{fields.greeting.trim()}</Greeting>
        <PriceSource wishes={shown} />
        <div className="mt-6 grid gap-4">
          {shown.map(({ id, title, note, mostWanted, terms, options, ...wish }) => {
            const kind = publicKind(wish.kind);
            // Always as if nothing had been chosen, because the real state would spoil it.
            const action = () => <Button disabled>{chooseText(kind)}</Button>;
            return (
              <Card key={id} title={title} note={note} mostWanted={mostWanted} level={3}>
                <Terms kind={kind} terms={terms} />
                <Options
                  kind={kind}
                  options={options}
                  action={fields.role === "guest" ? action : undefined}
                />
              </Card>
            );
          })}
        </div>
      </div>
      {fields.expiresAt !== null && <p className="mt-4">{worksUntil(fields.expiresAt)}</p>}
      {fields.language && <p className="mt-4">{languageOf(fields.language)}</p>}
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
