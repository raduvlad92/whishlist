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
import { languageNames } from "../ui/language.ts";
import { Options, PriceSource } from "../ui/Options.tsx";
import { More } from "../ui/More.tsx";
import { Themed } from "../ui/Themed.tsx";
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

  const page = `/lists/${list.id}`;
  const canClear = shown.length === list.wishes.length;
  return (
    <Screen
      title={share ? m.change_link() : m.create_link()}
      back={
        share
          ? { to: `${page}/links/${share.id}`, label: share.label }
          : { to: page, label: list.title }
      }
    >
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-7">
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
            <legend className="font-bold">{m.audience_question()}</legend>
            <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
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
          <legend className="font-bold">{m.selection_question()}</legend>
          <p className="text-muted">{m.selection_hint()}</p>
          <div className="mt-2 divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet">
            <div className="flex flex-wrap items-center justify-between gap-x-4 bg-tint px-3 py-1.5">
              <p className="font-bold">
                {m.selected_count({ count: shown.length, total: list.wishes.length })}
              </p>
              <Button
                look="quiet"
                onClick={() => onChange({ selection: canClear ? [] : everything })}
              >
                {canClear ? m.select_none() : m.select_all()}
              </Button>
            </div>
            {list.wishes.map((wish) => (
              <WishChoice
                key={wish.id}
                wish={wish}
                selection={selection}
                invalid={problem !== undefined}
                onSelect={select}
              />
            ))}
          </div>
          {problem && (
            <p id="selection-error" className="mt-1 font-medium text-danger">
              {problem}
            </p>
          )}
        </fieldset>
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
        <More
          title={m.link_more()}
          startsOpen={fields.expiresAt !== null || fields.language !== null}
          hasProblem={showErrors && errors.expiresAt !== undefined}
        >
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
        </More>
        {/* Always in reach, because a list can be long. */}
        <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 border-t-2 border-line bg-canvas px-4 py-3 sm:mx-0 sm:px-0">
          <Button type="submit">{m.preview()}</Button>
          <Link
            to={share ? `${page}/links/${share.id}` : page}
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
  const alone = wish.options.length === 1;
  const boxes = wish.options.map((option) => {
    const { id, label, price, offers } = option;
    const selected = selection.includes(id);
    const amount = price && priceText(wish.kind, price);
    const details = [kindText(wish.kind), label, amount].filter(Boolean).join(" · ");
    return (
      <div key={id}>
        <Choice
          type="checkbox"
          isFlat
          title={alone ? wish.title : label}
          hint={(alone ? details : amount) || undefined}
          checked={selected}
          invalid={invalid}
          onChange={() => onSelect(withShops(option), !selected)}
        />
        {selected && offers.length > 0 && (
          <fieldset className="pb-2 pl-8">
            <legend className="px-3 text-muted">
              {wish.kind === "experience" ? m.websites_to_show() : m.shops_to_show()}
            </legend>
            {offers.map((offer) => (
              <Choice
                key={offer.id}
                type="checkbox"
                isFlat
                title={shopHost(offer.url)}
                hint={(offer.price && formatPrice(offer.price, getLocale())) || undefined}
                checked={selection.includes(offer.id)}
                onChange={() => onSelect([offer.id], !selection.includes(offer.id))}
              />
            ))}
          </fieldset>
        )}
      </div>
    );
  });
  if (alone) return boxes[0];
  return (
    <fieldset>
      <legend className="float-left px-3 pt-3 font-extrabold">{wish.title}</legend>
      <div className="clear-both pl-3">{boxes}</div>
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
    const state = share ? null : { isNew: true };
    void navigate(`/lists/${list.id}/links/${shareId}`, { replace: true, state });
  });

  return (
    <Screen key="preview" title={m.preview_title()} intro={m.preview_intro()}>
      <Themed
        theme={list.theme}
        className="mt-6 overflow-hidden rounded-md bg-canvas text-ink shadow-sheet ring-8 ring-line"
      >
        <Cover title={list.title} greeting={fields.greeting.trim()} level={2} />
        <div className="p-4 sm:p-6">
          <PriceSource wishes={shown} />
          <div className="mt-4 grid gap-4">
            {shown.map((wish) => {
              const kind = publicKind(wish.kind);
              // Always as if nothing had been chosen, because the real state would spoil it.
              const action = (_: unknown, look: "primary" | "soft") => (
                <Button look={look} disabled>
                  {chooseText(kind)}
                </Button>
              );
              return (
                <Card key={wish.id} idea={{ ...wish, kind }}>
                  <Options
                    kind={kind}
                    options={wish.options}
                    action={fields.role === "guest" ? action : undefined}
                  />
                </Card>
              );
            })}
          </div>
        </div>
      </Themed>
      {fields.expiresAt !== null && <p className="mt-6">{worksUntil(fields.expiresAt)}</p>}
      {fields.language && <p className="mt-2">{languageOf(fields.language)}</p>}
      <form onSubmit={submit}>
        {problem && <Notice>{problem}</Notice>}
        {conflict && <Notice>{m.preview_outdated()}</Notice>}
        <div className="sticky bottom-0 -mx-4 mt-6 flex flex-wrap gap-3 border-t-2 border-line bg-canvas px-4 py-3 sm:mx-0 sm:px-0">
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
