import { useAction, useMutation, useQuery } from "convex/react";
import { useId } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { withinCap } from "../../shared/caps.ts";
import { type Language, LANGUAGES } from "../../shared/languages.ts";
import { amountText, parseAmount, type Price } from "../../shared/money.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { AmountField } from "../ui/AmountField.tsx";
import { Button, buttonStyle, Words } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Fold } from "../ui/Fold.tsx";
import { Icon, type IconName, LiveIcon } from "../ui/Icon.tsx";
import { languageNames, regionalLocale } from "../ui/language.ts";
import { addressToShare, canShare, passOn } from "../ui/passOn.ts";
import { Switch } from "../ui/Switch.tsx";
import { amountOf } from "../ui/words.ts";
import { endOf, lastDayBefore, today } from "./dates.ts";
import { ActionBar, Selected } from "./FormParts.tsx";
import { useKept } from "./kept.ts";
import type { OwnShare } from "./LinkPage.tsx";
import { LinkPreview } from "./LinkPreview.tsx";
import { hasEnded, lastDay, type OwnLink, type Role } from "./Links.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { decideAbout } from "./newIdeas.ts";
import { Panel } from "./Panel.tsx";
import { useReadList } from "./reading.ts";
import { Loading, Notice, Screen, Unsaved } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { useIsWide } from "./useIsWide.ts";
import { WishChoice, withShops } from "./WishChoice.tsx";
import { amountProblem } from "./wishForm.ts";

/** Creates a link, or changes what the one in the address shows. */
export function LinkEditor() {
  const { listId, shareId } = useParams();
  const list = useReadList(listId!);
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
  /** Everything that was ticked, also if the highest price leaves it out. Null for everything. */
  selection: Selection | null;
  /** Whether new ideas appear by themselves. Null for what makes sense for the role. */
  follows: boolean | null;
};

/** Everything is decided already, so that the next press can be the last one. */
const usual: Fields = {
  label: null,
  role: "guest",
  greeting: "",
  expiresAt: null,
  language: null,
  cap: "",
  selection: null,
  follows: null,
};

function initialFields(share: OwnShare | null): Fields {
  if (!share) return usual;
  const { label, role, expiresAt, language, selection, follows } = share;
  const cap = share.cap ? amountText(share.cap, regionalLocale()) : "";
  const greeting = share.greeting ?? "";
  return { label, role, greeting, expiresAt, language, cap, selection, follows };
}

/** A link for the person themselves never has one. They know what they wish for. */
function capOf({ role, cap }: Pick<Fields, "role" | "cap">, currency: Price["currency"]) {
  const amountMinor = role === "guest" ? parseAmount(cap) : null;
  return amountMinor === null ? null : { amountMinor, currency };
}

/** Most lists have one link for each side, and thinking of names for those is a chore. */
function suggestLabel(role: Role, list: OwnList, links: OwnLink[]) {
  const name = role === "guest" ? m.family_and_friends() : list.profileName.slice(0, 57);
  const taken = new Set(links.map(({ label }) => label));
  let label = name;
  for (let number = 2; taken.has(label); number++) label = `${name} ${number}`;
  return { label, isTaken: label !== name };
}

/** Nobody should feel asked for more than the highest price, so that takes an extra tick. */
const usuallyShown = ({ wishes }: OwnList, cap: Price | null) =>
  cap ? wishes.filter(({ kind }) => kind !== "contribution") : wishes;
const allOf = (wishes: OwnWish[]): Selection =>
  wishes.flatMap(({ options }) => options.flatMap(withShops));

type EditorProps = { list: OwnList; links: OwnLink[]; share: OwnShare | null };

/**
 * What a link shows, as a few sentences that are true already. Beside them is what people will see,
 * or on a phone behind the last of them.
 */
function Editor({ list, links, share }: EditorProps) {
  const navigate = useNavigate();
  const publish = useAction(api.owner.shares.publish);
  const reveal = useAction(api.owner.shares.reveal);
  const update = useMutation(api.owner.shares.update);
  const isWide = useIsWide();
  const kept = useKept(share ? `link ${share.id}` : `new link ${list.id}`, () => ({
    fields: initialFields(share),
    draftKey: crypto.randomUUID(),
  }));
  const { fields, draftKey } = kept.value;
  const change = (changed: Partial<Fields>) =>
    kept.change({ fields: { ...fields, ...changed }, draftKey });
  const suggested = suggestLabel(fields.role, list, links);
  const label = fields.label ?? suggested.label;
  const currency = share?.cap?.currency ?? list.currency;
  const cap = capOf(fields, currency);
  const everything = usuallyShown(list, cap);
  const selection = fields.selection ?? allOf(everything);
  const shown = selectedWishes(list.wishes, selection, cap);
  // The person themselves may not know about everything that is going to be on the list.
  const follows = fields.follows ?? fields.role === "guest";

  const errors = {
    label: label.trim() ? undefined : m.link_label_missing(),
    expiresAt: hasEnded(fields) ? m.link_expiry_past() : undefined,
    cap: fields.role === "guest" ? amountProblem(fields.cap) : undefined,
    selection:
      shown.length > 0
        ? undefined
        : cap && selection.length > 0
          ? m.selection_unfit()
          : m.selection_missing(),
  };
  const { form, submit, showErrors, saving, problem, conflict } = useForm(
    !Object.values(errors).some(Boolean),
    async () => {
      // Versions of what is on screen right now. If anything changed since, the server refuses.
      const wishes = shown.map(({ id, revision, options }) => ({
        wishId: id,
        revision,
        optionIds: options.map((option) => option.id),
        offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
      }));
      const { greeting, expiresAt, language, role } = fields;
      const details = { label, greeting, expiresAt, language, cap, follows };
      const approval = { ...details, listRevision: list.revision, wishes };
      const finish = (shareId: string, state: object) => {
        kept.forget();
        decideAbout(list, list.wishes);
        void navigate(`/lists/${list.id}/links/${shareId}`, { replace: true, state });
      };
      if (share) {
        await update({ shareId: share.id, ...approval });
        return finish(share.id, { isChanged: true });
      }
      const created = publish({ listId: list.id, draftKey, role, ...approval });
      const address = created.then(async (shareId) => {
        const { publicId, secret } = await reveal({ shareId });
        return addressToShare(`/g/${publicId}`, secret!, language ?? getLocale());
      });
      // Not after the answers, because browsers only allow this right after a press.
      const passedOn = passOn(address);
      const shareId = await created;
      finish(shareId, { isNew: true, isCopied: (await passedOn) === "copied" });
    },
  );
  const select = (ids: string[], chosen: boolean) => {
    const others = selection.filter((id) => !ids.includes(id));
    change({ selection: chosen ? [...others, ...ids] : others });
  };
  const setCap = (text: string) => {
    const isFirst = !cap && capOf({ role: "guest", cap: text }, currency) !== null;
    const left = allOf(list.wishes.filter(({ kind }) => kind === "contribution"));
    const kept = fields.selection?.filter((id) => !left.includes(id));
    change({ cap: text, ...(isFirst && kept && { selection: kept }) });
  };
  const missing = showErrors ? errors.selection : undefined;
  const total = list.wishes.length;
  const roles = [
    { role: "guest", icon: "people", name: m.family_and_friends(), hint: m.givers_hint() },
    { role: "recipient", icon: "person", name: list.profileName, hint: m.recipient_hint() },
  ] as const;
  const nameField = (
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
          onChange={(event) => change({ label: event.target.value })}
        />
      )}
    </Field>
  );
  // With two links for the same kind of people, only a name tells them apart.
  const needsName = !share && suggested.isTaken;

  const page = `/lists/${list.id}`;
  const back = share
    ? { to: `${page}/links/${share.id}`, label: share.label }
    : { to: page, label: list.title };
  const preview = <LinkPreview list={list} fields={fields} shown={shown} />;
  return (
    <Screen title={share ? m.edit_idea_title() : m.share_question()} back={back} isWide>
      {kept.wasKept && <Unsaved onDiscard={kept.restart} />}
      <div className="mt-5 items-start gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_25rem]">
        <form ref={form} onSubmit={submit} noValidate className="grid gap-5">
          {!share && (
            <fieldset>
              <legend className="sr-only">{m.share_question()}</legend>
              <div className="grid grid-cols-2 gap-3">
                {roles.map(({ role, icon, name, hint }) => (
                  <RoleTile
                    key={role}
                    icon={icon}
                    name={name}
                    hint={hint}
                    checked={fields.role === role}
                    onChange={() => change({ role })}
                  />
                ))}
              </div>
            </fieldset>
          )}
          {needsName && nameField}
          <Panel>
            <Fold
              icon="idea"
              title={
                shown.length === total
                  ? m.all_ideas_shown({ count: total })
                  : m.ideas_shown({ count: shown.length, total })
              }
              hint={follows ? m.follows_on() : m.follows_off()}
              hasProblem={missing !== undefined}
              isFlush
            >
              <fieldset aria-describedby={missing && "selection-error"}>
                <legend className="sr-only">{m.selection_question()}</legend>
                <div className="divide-y divide-line">
                  <Switch
                    icon="plus"
                    title={m.follow_list()}
                    checked={follows}
                    onChange={() => change({ follows: !follows })}
                  />
                  <Selected
                    count={shown.length}
                    total={total}
                    most={everything.filter((wish) => fits(wish, cap)).length}
                    error={missing ? { id: "selection-error", text: missing } : undefined}
                    onChange={(all) => change({ selection: all ? allOf(everything) : [] })}
                  />
                  {list.wishes.map((wish) => (
                    <WishChoice
                      key={wish.id}
                      wish={wish}
                      selection={selection}
                      cap={cap}
                      hasPictures={list.wishes.some(({ picture }) => picture !== null)}
                      invalid={missing !== undefined}
                      onSelect={select}
                    />
                  ))}
                </div>
              </fieldset>
            </Fold>
            <Fold
              icon="message"
              title={fields.greeting.trim() ? m.greeting() : m.add_greeting()}
              hint={fields.greeting.trim() || undefined}
            >
              <Field label={m.greeting()} example={m.greeting_example()}>
                {(control) => (
                  <textarea
                    {...control}
                    rows={2}
                    value={fields.greeting}
                    maxLength={LIMITS.greetingLength}
                    onChange={(event) => change({ greeting: event.target.value })}
                  />
                )}
              </Field>
            </Fold>
            <Fold
              icon="sliders"
              title={m.more_settings()}
              hint={[
                cap && m.shown_up_to({ amount: amountOf(cap) }),
                fields.expiresAt !== null && lastDay(fields.expiresAt).date,
                fields.language && languageNames[fields.language],
              ]
                .filter(Boolean)
                .join(" · ")}
              hasProblem={
                showErrors &&
                Boolean(errors.expiresAt || errors.cap || (errors.label && !needsName))
              }
            >
              {fields.role === "guest" && (
                <AmountField
                  label={m.link_cap({ currency })}
                  icon="tag"
                  hint={m.link_cap_hint()}
                  error={showErrors ? errors.cap : undefined}
                  value={fields.cap}
                  onChange={setCap}
                />
              )}
              <Field
                label={m.link_expiry()}
                icon="calendar"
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
                      change({ expiresAt: value ? endOf(value) : null })
                    }
                  />
                )}
              </Field>
              <Field label={m.link_language()} icon="globe">
                {(control) => (
                  <select
                    {...control}
                    value={fields.language ?? ""}
                    onChange={({ target: { value } }) =>
                      change({ language: (value as Language) || null })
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
              {!needsName && nameField}
            </Fold>
            {!isWide && (
              <Fold icon="look" title={m.preview_title()} isFlush>
                {preview}
              </Fold>
            )}
          </Panel>
          <ActionBar
            notice={
              problem ? (
                <Notice>{problem}</Notice>
              ) : (
                conflict && <Notice>{m.preview_outdated()}</Notice>
              )
            }
          >
            <Button type="submit" disabled={saving}>
              {!share && <Icon name={canShare ? "share" : "copy"} />}
              <Words isBusy={saving} busy={m.saving()}>
                {share ? m.save() : canShare ? m.share() : m.copy_link()}
              </Words>
            </Button>
            <Link to={back.to} onClick={kept.forget} className={buttonStyle("secondary")}>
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
            <h2 id="preview" className="flex items-center gap-2 bg-tint px-4 py-2.5 font-bold">
              <Icon name="look" className="size-5 text-accent" />
              {m.preview_title()}
            </h2>
            {preview}
          </section>
        )}
      </div>
    </Screen>
  );
}

const fits = ({ kind, options }: OwnWish, cap: Price | null) =>
  options.some((option) => withinCap(kind, option, cap));

type RoleProps = {
  icon: IconName;
  name: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
};

/** One kind of people to share with. */
function RoleTile({ icon, name, hint, checked, onChange }: RoleProps) {
  const id = useId();
  return (
    <label className="relative flex cursor-pointer flex-col items-center gap-1 rounded-md border-2 border-edge bg-surface px-3 py-4 text-center hover:border-accent has-checked:border-accent has-checked:bg-tint has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
      <input
        type="radio"
        name="role"
        aria-labelledby={id}
        aria-describedby={`${id}-hint`}
        // As large as its label, so that screen readers on phones can find and outline it.
        className="absolute inset-0 cursor-[inherit] opacity-0"
        checked={checked}
        onChange={onChange}
      />
      <LiveIcon state={String(checked)} name={icon} className="size-10 stroke-[1.5] text-accent" />
      <span id={id} className="leading-tight font-bold long-words">
        {name}
      </span>
      <span id={`${id}-hint`} className="text-sm leading-snug text-muted">
        {hint}
      </span>
      {checked && (
        <span className="absolute top-2 right-2 rounded-full bg-accent p-1 text-on-accent">
          <Icon name="check" className="size-4 stroke-3" />
        </span>
      )}
    </label>
  );
}
