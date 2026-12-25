import { useAction, useMutation, useQuery } from "convex/react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { languageNames } from "../ui/language.ts";
import { More } from "../ui/More.tsx";
import { endOf, lastDayBefore, today } from "./dates.ts";
import { Choice } from "./FormParts.tsx";
import { useKept } from "./kept.ts";
import type { OwnShare } from "./LinkPage.tsx";
import { LinkPreview } from "./LinkPreview.tsx";
import { hasEnded, type OwnLink, type Role } from "./Links.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { Loading, Notice, Screen, Unsaved } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { useIsWide } from "./useIsWide.ts";
import { WishChoice, withShops } from "./WishChoice.tsx";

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
  selection: Selection;
};

function initialFields(share: OwnShare | null): Fields {
  // Nothing is selected at first. Sharing is always a choice.
  const none = { greeting: "", expiresAt: null, language: null, selection: [] };
  if (!share) return { ...none, label: null, role: "guest" };
  const { label, role, greeting, expiresAt, language, selection } = share;
  return { label, role, greeting: greeting ?? "", expiresAt, language, selection };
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
  const [search] = useSearchParams();
  const kept = useKept(share ? `link ${share.id}` : `new link ${list.id}`, () => ({
    fields: initialFields(share),
    draftKey: crypto.randomUUID(),
  }));
  const { fields, draftKey } = kept.value;
  const label = fields.label ?? suggestLabel(fields.role, list, links);
  const shown = selectedWishes(list.wishes, fields.selection);

  async function save() {
    // Versions of what is on screen right now. If anything changed since, the server refuses.
    const wishes = shown.map(({ id, revision, options }) => ({
      wishId: id,
      revision,
      optionIds: options.map((option) => option.id),
      offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
    }));
    const { greeting, expiresAt, language, role } = fields;
    const details = { label, greeting, expiresAt, language };
    const approval = { ...details, listRevision: list.revision, wishes };
    const shareId = share
      ? (await update({ shareId: share.id, ...approval }), share.id)
      : await publish({ listId: list.id, draftKey, role, ...approval });
    kept.forget();
    const state = share ? { isChanged: true } : { isNew: true };
    void navigate(`/lists/${list.id}/links/${shareId}`, { replace: true, state });
  }

  const step = { list, share, fields, label, shown, save };
  // After a reload the choices are gone, so there is nothing to preview.
  const complete = label.trim() && shown.length > 0 && !hasEnded(fields);
  return search.has("preview") && complete && !isWide ? (
    <PreviewStep {...step} />
  ) : (
    <Choices
      {...step}
      isWide={isWide}
      onChange={(changed) => kept.change({ fields: { ...fields, ...changed }, draftKey })}
      onCancel={kept.forget}
      onDiscard={kept.wasKept ? kept.restart : null}
    />
  );
}

type ChoicesProps = StepProps & {
  isWide: boolean;
  onChange: (changed: Partial<Fields>) => void;
  onCancel: () => void;
  /** Only if the form opened with something in it that was never saved. */
  onDiscard: (() => void) | null;
};

function Choices(props: ChoicesProps) {
  const { list, share, fields, label, shown, save, isWide, onChange, onCancel, onDiscard } = props;
  const [, setSearch] = useSearchParams();
  const errors = {
    label: label.trim() ? undefined : m.link_label_missing(),
    expiresAt: hasEnded(fields) ? m.link_expiry_past() : undefined,
    selection: shown.length > 0 ? undefined : m.selection_missing(),
  };
  const { form, submit, showErrors, saving, problem, conflict } = useForm(
    !errors.label && !errors.expiresAt && !errors.selection,
    isWide ? save : async () => setSearch({ preview: "" }),
  );
  const { selection } = fields;
  const select = (ids: string[], chosen: boolean) => {
    const others = selection.filter((id) => !ids.includes(id));
    onChange({ selection: chosen ? [...others, ...ids] : others });
  };
  const everything = list.wishes.flatMap(({ options }) => options.flatMap(withShops));
  const isEverything = shown.length === list.wishes.length;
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
          <fieldset aria-describedby={missing && "selection-error"}>
            <legend className="font-bold">{m.selection_question()}</legend>
            <p className="text-muted">{m.selection_hint()}</p>
            <div className="mt-2 divide-y divide-line overflow-hidden rounded-md bg-surface shadow-sheet">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-tint py-1.5 pr-1.5 pl-3">
                <p className="font-bold">
                  {m.selected_count({ count: shown.length, total: list.wishes.length })}
                </p>
                <Button
                  look={shown.length === 0 ? "choice" : "quiet"}
                  onClick={() => onChange({ selection: isEverything ? [] : everything })}
                >
                  {isEverything ? m.select_none() : m.select_all()}
                </Button>
                {missing && (
                  <p id="selection-error" className="w-full pb-1 font-medium text-danger">
                    {missing}
                  </p>
                )}
              </div>
              {list.wishes.map((wish) => (
                <WishChoice
                  key={wish.id}
                  wish={wish}
                  selection={selection}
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
          <Problems problem={problem} conflict={conflict} />
          <Bar>
            <Button type="submit" disabled={saving}>
              {!isWide ? m.preview() : saving ? m.saving() : share ? m.save() : m.create_link()}
            </Button>
            <Link to={back.to} onClick={onCancel} className={buttonStyle("secondary")}>
              {m.cancel()}
            </Link>
          </Bar>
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
        <Problems problem={problem} conflict={conflict} />
        <Bar>
          {!share && <p className="w-full font-medium">{m.not_created_yet()}</p>}
          <Button type="submit" disabled={saving}>
            {saving ? m.saving() : share ? m.save() : m.create_link()}
          </Button>
          <Button look="secondary" disabled={saving} onClick={() => void navigate(-1)}>
            {m.back_to_choices()}
          </Button>
        </Bar>
      </form>
    </Screen>
  );
}

function Problems({ problem, conflict }: { problem: string | null; conflict: boolean }) {
  if (problem) return <Notice>{problem}</Notice>;
  return conflict ? <Notice>{m.preview_outdated()}</Notice> : null;
}

/** Always in reach, because a list can be long. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-x-3 gap-y-2 border-t-2 border-line bg-canvas px-4 py-3 sm:mx-0 sm:px-0">
      {children}
    </div>
  );
}
