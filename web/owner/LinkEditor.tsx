import { useAction, useMutation, useQuery } from "convex/react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { withinCap } from "../../shared/caps.ts";
import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { amountText, parseAmount, type Price } from "../../shared/money.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { AmountField } from "../ui/AmountField.tsx";
import { Button, buttonStyle, Words } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { Field } from "../ui/Field.tsx";
import { languageNames, regionalLocale } from "../ui/language.ts";
import { More } from "../ui/More.tsx";
import { endOf, lastDayBefore, today } from "./dates.ts";
import { ActionBar, Selected } from "./FormParts.tsx";
import { useKept } from "./kept.ts";
import type { OwnShare } from "./LinkPage.tsx";
import { LinkPreview } from "./LinkPreview.tsx";
import { hasEnded, type OwnLink, type Role } from "./Links.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { decideAbout } from "./newIdeas.ts";
import { Loading, Notice, Screen, Unsaved } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { useIsWide } from "./useIsWide.ts";
import { useStep } from "./useStep.ts";
import { WishChoice, withShops } from "./WishChoice.tsx";
import { amountProblem } from "./wishForm.ts";

/** Creates a link, or changes what the one in the address shows. */
export function LinkEditor() {
  const { listId, shareId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const links = useQuery(api.owner.shares.forList, { listId: listId! });
  const share = useQuery(api.owner.shares.get, shareId ? { shareId } : "skip");
  if (list === undefined || links === undefined || (shareId && share === undefined)) {
    return <Loading />;
  }
  if (list === null) return <Missing />;
  if (!shareId) return <Editor list={list} links={links} share={null} />;
  if (share?.listId !== list.id || share.state !== "active") return <Missing />;
  return <Editor list={list} links={links} share={share} />;
}

type Fields = {
  /** Null until they type one, so that it can follow who the link is for. */
  label: string | null;
  role: Role;
  greeting: string;
  expiresAt: number | null;
  language: Language | null;
  /** The highest price, as it was typed. */
  cap: string;
  /** Everything that was ticked, also if the highest price leaves it out. */
  selection: Selection;
};

function initialFields(share: OwnShare | null): Fields {
  // Nothing is selected at first. Sharing is always a choice.
  const none = { greeting: "", expiresAt: null, language: null, cap: "", selection: [] };
  if (!share) return { ...none, label: null, role: "guest" };
  const { label, role, expiresAt, language, selection } = share;
  const cap = share.cap ? amountText(share.cap, regionalLocale()) : "";
  return { label, role, greeting: share.greeting ?? "", expiresAt, language, cap, selection };
}

/** A link for the person themselves never has one. They know what they wish for. */
function capOf({ role, cap }: Pick<Fields, "role" | "cap">, currency: Price["currency"]) {
  const amountMinor = role === "guest" ? parseAmount(cap) : null;
  return amountMinor === null ? null : { amountMinor, currency };
}

/** Most lists have one link for each side, and thinking of names for those is a chore. */
function suggestLabel(role: Role, list: OwnList, links: OwnLink[]): string {
  const name = role === "guest" ? m.family_and_friends() : list.profileName.slice(0, 57);
  const taken = new Set(links.map(({ label }) => label));
  let label = name;
  for (let number = 2; taken.has(label); number++) label = `${name} ${number}`;
  return label;
}

type StepProps = {
  list: OwnList;
  share: OwnShare | null;
  fields: Fields;
  label: string;
  cap: Price | null;
  /** The currency of the highest price. */
  currency: Price["currency"];
  /** The selected ideas and options as they are right now. */
  shown: OwnWish[];
  save: () => Promise<void>;
};
type EditorProps = { list: OwnList; links: OwnLink[]; share: OwnShare | null };

/**
 * With enough room, the preview is beside the choices. On a phone it is a second step, which has
 * its own address, so that Back returns to the choices instead of losing them.
 */
function Editor({ list, links, share }: EditorProps) {
  const navigate = useNavigate();
  const publish = useAction(api.owner.shares.publish);
  const update = useMutation(api.owner.shares.update);
  const isWide = useIsWide();
  const kept = useKept(share ? `link ${share.id}` : `new link ${list.id}`, () => ({
    fields: initialFields(share),
    draftKey: crypto.randomUUID(),
  }));
  const { fields, draftKey } = kept.value;
  const label = fields.label ?? suggestLabel(fields.role, list, links);
  const currency = share?.cap?.currency ?? list.currency;
  const cap = capOf(fields, currency);
  const shown = selectedWishes(list.wishes, fields.selection, cap);

  async function save() {
    // Versions of what is on screen right now. If anything changed since, the server refuses.
    const wishes = shown.map(({ id, revision, options }) => ({
      wishId: id,
      revision,
      optionIds: options.map((option) => option.id),
      offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
    }));
    const { greeting, expiresAt, language, role } = fields;
    const details = { label, greeting, expiresAt, language, cap };
    const approval = { ...details, listRevision: list.revision, wishes };
    const shareId = share
      ? (await update({ shareId: share.id, ...approval }), share.id)
      : await publish({ listId: list.id, draftKey, role, ...approval });
    kept.forget();
    decideAbout(list, list.wishes);
    const state = share ? { isChanged: true } : { isNew: true };
    void navigate(`/lists/${list.id}/links/${shareId}`, { replace: true, state });
  }

  const step = { list, share, fields, label, cap, currency, shown, save };
  const isComplete = label.trim() !== "" && shown.length > 0 && !hasEnded(fields);
  const preview = useStep("preview", isComplete && !isWide);
  return preview.isOpen ? (
    <PreviewStep {...step} />
  ) : (
    <Choices
      {...step}
      isWide={isWide}
      onPreview={preview.open}
      onChange={(changed) => kept.change({ fields: { ...fields, ...changed }, draftKey })}
      onCancel={kept.forget}
      onDiscard={kept.wasKept ? kept.restart : null}
    />
  );
}

type ChoicesProps = StepProps & {
  isWide: boolean;
  onPreview: () => void;
  onChange: (changed: Partial<Fields>) => void;
  onCancel: () => void;
  /** Only if the form opened with something in it that was never saved. */
  onDiscard: (() => void) | null;
};

function Choices(props: ChoicesProps) {
  const { list, share, fields, label, cap, currency, shown, save, isWide } = props;
  const { onPreview, onChange, onCancel, onDiscard } = props;
  const errors = {
    label: label.trim() ? undefined : m.link_label_missing(),
    expiresAt: hasEnded(fields) ? m.link_expiry_past() : undefined,
    cap: fields.role === "guest" ? amountProblem(fields.cap) : undefined,
    selection:
      shown.length > 0
        ? undefined
        : cap && fields.selection.length > 0
          ? m.selection_unfit()
          : m.selection_missing(),
  };
  const { form, submit, showErrors, saving, problem, conflict } = useForm(
    !Object.values(errors).some(Boolean),
    isWide ? save : async () => onPreview(),
  );
  const { selection } = fields;
  const select = (ids: string[], chosen: boolean) => {
    const others = selection.filter((id) => !ids.includes(id));
    onChange({ selection: chosen ? [...others, ...ids] : others });
  };
  /** Nobody should feel asked for more than the highest price, so that takes an extra tick. */
  const contributions = list.wishes.filter(({ kind }) => kind === "contribution");
  const usual = cap ? list.wishes.filter((wish) => !contributions.includes(wish)) : list.wishes;
  const everything = usual.flatMap(({ options }) => options.flatMap(withShops));
  const setCap = (text: string) => {
    const isFirst = !cap && capOf({ role: "guest", cap: text }, currency) !== null;
    const left: string[] = contributions.flatMap(({ options }) => options.map(({ id }) => id));
    onChange({
      cap: text,
      ...(isFirst && { selection: selection.filter((id) => !left.includes(id)) }),
    });
  };
  const hasPictures = list.wishes.some(({ picture }) => picture !== null);
  const missing = showErrors ? errors.selection : undefined;

  const page = `/lists/${list.id}`;
  const back = share
    ? { to: `${page}/links/${share.id}`, label: share.label }
    : { to: page, label: list.title };
  return (
    <Screen title={share ? m.change_link() : m.create_link()} back={back} isWide>
      {onDiscard && <Unsaved onDiscard={onDiscard} />}
      <div className="mt-6 items-start gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_25rem]">
        <form ref={form} onSubmit={submit} noValidate className="grid gap-7">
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
          {fields.role === "guest" && (
            <AmountField
              label={m.link_cap({ currency })}
              hint={m.link_cap_hint()}
              error={showErrors ? errors.cap : undefined}
              className="sm:max-w-48"
              value={fields.cap}
              onChange={setCap}
            />
          )}
          <fieldset aria-describedby={missing && "selection-error"}>
            <legend className="font-bold">{m.selection_question()}</legend>
            <p className="text-muted">{m.selection_hint()}</p>
            <div className="mt-2 divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet">
              <Selected
                count={shown.length}
                total={list.wishes.length}
                most={usual.filter((wish) => fits(wish, cap)).length}
                error={missing ? { id: "selection-error", text: missing } : undefined}
                onChange={(all) => onChange({ selection: all ? everything : [] })}
              />
              {list.wishes.map((wish) => (
                <WishChoice
                  key={wish.id}
                  wish={wish}
                  selection={selection}
                  cap={cap}
                  hasPictures={hasPictures}
                  invalid={missing !== undefined}
                  onSelect={select}
                />
              ))}
            </div>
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
          <Field
            label={m.link_label()}
            hint={m.link_label_hint()}
            error={showErrors ? errors.label : undefined}
          >
            {(control) => (
              <input
                {...control}
                value={label}
                maxLength={60}
                autoComplete="off"
                onChange={(event) => onChange({ label: event.target.value })}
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
          <ActionBar notice={noticeFor(problem, conflict)}>
            <Button type="submit" disabled={saving}>
              {isWide ? (
                <Words isBusy={saving} busy={m.saving()}>
                  {share ? m.save() : m.create_link()}
                </Words>
              ) : (
                m.preview()
              )}
            </Button>
            <Link to={back.to} onClick={onCancel} className={buttonStyle("secondary")}>
              {m.cancel()}
            </Link>
          </ActionBar>
        </form>
        {isWide && (
          <section
            aria-labelledby="preview"
            // Focus, because a long list scrolls in here and not with the page.
            tabIndex={0}
            className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-y-auto rounded-md shadow-sheet ring-2 ring-line"
          >
            <h2 id="preview" className="bg-tint px-4 py-2.5 font-bold">
              {m.preview_title()}
            </h2>
            <LinkPreview list={list} fields={fields} shown={shown} />
          </section>
        )}
      </div>
    </Screen>
  );
}

const fits = ({ kind, options }: OwnWish, cap: Price | null) =>
  options.some((option) => withinCap(kind, option, cap));

/** On a phone, the last look before the link exists. */
function PreviewStep({ list, share, fields, shown, save }: StepProps) {
  const navigate = useNavigate();
  const { submit, saving, problem, conflict } = useForm(true, save);
  return (
    <Screen key="preview" title={m.preview_title()} intro={m.preview_intro()}>
      <div className="mt-5 overflow-hidden rounded-md shadow-sheet ring-8 ring-line">
        <LinkPreview list={list} fields={fields} shown={shown} />
      </div>
      <form onSubmit={submit} className="mt-6">
        <ActionBar isSecondStep notice={noticeFor(problem, conflict)}>
          {!share && <p className="w-full font-medium">{m.not_created_yet()}</p>}
          <Button type="submit" disabled={saving}>
            <Words isBusy={saving} busy={m.saving()}>
              {share ? m.save() : m.create_link()}
            </Words>
          </Button>
          <Button look="secondary" disabled={saving} onClick={() => void navigate(-1)}>
            {m.back_to_choices()}
          </Button>
        </ActionBar>
      </form>
    </Screen>
  );
}

function noticeFor(problem: string | null, conflict: boolean) {
  if (problem) return <Notice>{problem}</Notice>;
  return conflict && <Notice>{m.preview_outdated()}</Notice>;
}
