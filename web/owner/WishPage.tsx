import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { type Kind, TERMS } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { More } from "../ui/More.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { amountOf, kindIcon, priceSummary } from "../ui/words.ts";
import { answersFrom, ChangedLinks, changedLinks, noChoices } from "./ChangedLinks.tsx";
import { CurrencyField, FormFooter } from "./FormParts.tsx";
import { useKept } from "./kept.ts";
import { IdeaPreview, NoPreview } from "./LinkPreview.tsx";
import { hasEnded, isLimited, lacksPrice, type OwnLink, shownPart, useShowing } from "./Links.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { startWith } from "./newIdeas.ts";
import { OptionEditor } from "./OptionEditor.tsx";
import { PictureField } from "./PictureField.tsx";
import type { Copied } from "./privateIdea.ts";
import { explain, refusalOf } from "./refusals.ts";
import { Loading, Notice, Screen, Unsaved } from "./Screen.tsx";
import { TagsField } from "./TagsField.tsx";
import { TermField } from "./TermField.tsx";
import { useForm } from "./useForm.ts";
import { useIsWide } from "./useIsWide.ts";
import { usePicture } from "./usePicture.ts";
import { useShopPages } from "./useShopPages.tsx";
import { useStep } from "./useStep.ts";
import { forgetView } from "./views.ts";
import {
  type Draft,
  draftOf,
  fieldsFrom,
  fieldsOf,
  previewOf,
  readFields,
  type WishFields,
  withKind,
  withProduct,
} from "./wishForm.ts";

/** Adds an idea, or shows the one that the address names, with everything that can be done to it. */
export function WishPage() {
  const { listId, wishId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const links = useQuery(api.owner.shares.forList, { listId: listId! });
  const showing = useQuery(api.owner.shares.forWish, wishId ? { wishId } : "skip");
  const [isRemoving, setIsRemoving] = useState(false);
  if (list === undefined || links === undefined) return <Loading />;
  if (list === null) return <Missing />;
  if (!wishId) return <WishEditor list={list} links={links} showing={[]} wish={null} />;
  if (showing === undefined) return <Loading />;
  const wish = list.wishes.find(({ id }) => id === wishId);
  // It is gone from the list a moment before the page changes.
  if (!wish) return isRemoving ? <Loading /> : <Missing />;
  const all = { list, links, showing, wish };
  return <WishEditor {...all} onRemoving={setIsRemoving} />;
}

type EditorProps = {
  list: OwnList;
  links: OwnLink[];
  /** What was approved for each link that shows this idea. */
  showing: FunctionReturnType<typeof api.owner.shares.forWish>;
  wish: OwnWish | null;
  onRemoving?: (isRemoving: boolean) => void;
};

function WishEditor({ list, links, showing, wish, onRemoving = () => {} }: EditorProps) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.wishes.add);
  const update = useMutation(api.owner.wishes.update);
  /** What CopyPage took from a private idea, or what was already typed on the page of the list. */
  const { state } = useLocation() as { state: { copied?: Copied; title?: string } | null };
  const copied = (!wish && state?.copied) || null;
  const title = (!wish && state?.title) || "";
  // Whatever was taken along starts a form of its own, and never continues an earlier one.
  const form = wish ? draftOf(wish) : copied ? `copy ${list.id}` : `new idea ${list.id} ${title}`;
  const kept = useKept<Draft>(form, () => ({
    fields: copied
      ? fieldsFrom(copied, list.currency)
      : { ...fieldsOf(wish, list.currency), ...(title && { title }) },
    revision: wish?.revision ?? 0,
    ...(copied && { picture: copied.picture }),
  }));
  const { fields, revision } = kept.value;
  const setFields = (changed: WishFields) => kept.change({ ...kept.value, fields: changed });
  const change = (changed: Partial<WishFields>) => setFields({ ...fields, ...changed });
  const picture = usePicture(kept, wish?.picture ?? null);
  const shops = useShopPages(picture, (key, link, product) =>
    kept.amend((draft) => ({
      ...draft,
      fields: withProduct(draft.fields, key, link, product, Date.now()),
    })),
  );

  const locked = wish?.kindLocked ?? false;
  const { wish: read, errors } = readFields(fields);
  // People may have pledged for this target, so it has a page of its own.
  const hasFixedTarget = locked && wish?.kind === "contribution";
  const input = read && (hasFixedTarget ? { ...read, options: wish.options } : read);
  const {
    form: element,
    submit,
    showErrors,
    dismissConflict,
    ...status
  } = useForm(input !== null, async () => {
    if (!input) return;
    let saved: string;
    if (wish) {
      // Saving again after being told about a conflict means "use mine".
      const base = status.conflict ? wish.revision : revision;
      // If it was changed somewhere else, the server says so before anything is asked.
      if (changed.current.length > 0 && !question.isOpen && base === wish.revision) {
        kept.change({ ...kept.value, revision: base });
        dismissConflict();
        setChoices(noChoices);
        question.open();
        return false;
      }
      const links = answersFrom(changed.current, choices);
      const edit = { wishId: wish.id, revision: base, wish: input, links };
      await picture.saveWith((pictureId) => update({ ...edit, pictureId }));
      saved = wish.id;
    } else {
      startWith(list);
      const added = { listId: list.id, wish: input };
      saved = await picture.saveWith((pictureId) => add({ ...added, pictureId }));
      forgetView(list.id);
    }
    kept.forget();
    void navigate(`/lists/${list.id}`, { state: { saved }, replace: question.isOpen });
  });
  const reload = () => {
    picture.stop();
    kept.restart();
    dismissConflict();
  };
  const changedNow = wish && input ? changedLinks(showing, wish, input) : [];
  // Once the change is saved, it is news to no link any more. The question stays for that moment.
  const changed = useRef(changedNow);
  if (!status.saving) changed.current = changedNow;
  const [choices, setChoices] = useState(noChoices);
  const question = useStep("links", changed.current.length > 0);

  const isWide = useIsWide();
  const working = links.filter((link) => !hasEnded(link));
  const shownIn = wish && working.length > 0 && <Showing wish={wish} links={working} />;
  // On a phone it comes after a long form, except for an idea that nobody else can see yet.
  const [isPrivate] = useState(
    () =>
      wish !== null && working.every((link) => ["none", "unfit"].includes(shownPart(link, wish))),
  );
  const isFirst = isPrivate && !isWide;
  if (question.isOpen && input) {
    return (
      <ChangedLinks
        {...status}
        list={list}
        edited={input}
        links={changed.current}
        choices={choices}
        onChange={setChoices}
        form={element}
        onSubmit={submit}
        onReload={reload}
      />
    );
  }
  return (
    <Screen
      title={copied ? m.copy_review_title() : wish ? m.edit_idea_title() : m.add_idea()}
      intro={copied && m.copy_review_intro({ list: list.title })}
      back={{ to: `/lists/${list.id}`, label: list.title }}
      isWide
    >
      {kept.wasKept && <Unsaved onDiscard={reload} />}
      <div className="mt-5 grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {isFirst && shownIn}
        <form ref={element} onSubmit={submit} noValidate className="grid gap-6">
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
          {hasFixedTarget ? (
            <FixedTarget wish={wish} />
          ) : (
            <OptionEditor
              fields={fields}
              errors={showErrors ? errors : null}
              shops={shops}
              onChange={change}
            />
          )}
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
          <PictureField
            choice={picture}
            hint={m.picture_hint()}
            onAnother={shops.another}
            title={fields.title.trim() || "…"}
            isSmall={isWide}
          />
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
            {!hasFixedTarget && (
              <CurrencyField
                value={fields.currency}
                onChange={(currency) => change({ currency })}
              />
            )}
          </More>
          {/* The same words whether or not somebody did choose it. */}
          {locked && <p className="text-muted">{m.edit_keeps_choice()}</p>}
          <FormFooter
            {...status}
            onReload={reload}
            back={copied ? "/private" : `/lists/${list.id}`}
            onCancel={kept.forget}
          />
        </form>
        <div className="grid gap-6 lg:sticky lg:top-6">
          {isWide && (
            <section aria-labelledby="preview">
              <h2 id="preview" className="leading-[1.45] font-bold">
                {m.preview_idea()}
              </h2>
              {shownIn && <p className="text-muted">{m.preview_idea_hint()}</p>}
              <div className="mt-2">
                {fields.title.trim() || picture.shown ? (
                  <IdeaPreview
                    idea={{ ...previewOf(fields), picture: picture.shown }}
                    role="guest"
                  />
                ) : (
                  <NoPreview>{m.preview_idea_empty()}</NoPreview>
                )}
              </div>
            </section>
          )}
          {!isFirst && shownIn}
          {wish && <Remove wish={wish} onRemoving={onRemoving} onRemoved={kept.forget} />}
        </div>
      </div>
    </Screen>
  );
}

function FixedTarget({ wish }: { wish: OwnWish }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <p className="text-lg font-bold">{priceSummary(wish.kind, wish.options)}</p>
      <Link to="target" className={buttonStyle("quiet")}>
        {m.change_target()}
      </Link>
    </div>
  );
}

/** Which links show the idea. Takes effect at once, unlike everything in the form. */
function Showing({ wish, links }: { wish: OwnWish; links: OwnLink[] }) {
  const { problem, change } = useShowing();
  const states = { none: m.shown_none(), part: m.shown_part(), all: m.shown_all() };
  const stateIn = (link: OwnLink, part: ReturnType<typeof shownPart>) => {
    const amount = link.cap ? amountOf(link.cap) : "";
    if (part === "unfit") {
      return lacksPrice(link, wish) ? m.shown_unpriced({ amount }) : m.shown_unfit({ amount });
    }
    return part === "all" && isLimited(link, wish) ? m.shown_up_to({ amount }) : states[part];
  };
  const actions = { none: m.show(), part: m.show_whole(), all: m.hide() };
  return (
    <section
      aria-labelledby="shown-in"
      className="rounded-md bg-surface px-4 pt-3 pb-1 shadow-sheet"
    >
      <h2 id="shown-in" className="text-lg font-extrabold">
        {m.shown_in_title()}
      </h2>
      <ul className="mt-1 divide-y divide-line">
        {links.map((link) => {
          const part = shownPart(link, wish);
          return (
            <li key={link.id} className="flex flex-wrap items-center gap-x-3 py-1.5">
              <div className="min-w-0 flex-1 basis-36">
                <h3 id={`${link.id}-name`} className="leading-snug font-bold wrap-anywhere">
                  {link.label}
                </h3>
                <p aria-live="polite" className="text-muted">
                  {stateIn(link, part)}
                </p>
              </div>
              {part !== "unfit" && (
                <Button
                  id={`${link.id}-do`}
                  look={part === "all" ? "plain" : "choice"}
                  aria-labelledby={`${link.id}-do ${link.id}-name`}
                  onClick={() => change(link, [wish], part !== "all")}
                >
                  {actions[part]}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {problem && <Notice>{problem}</Notice>}
    </section>
  );
}

type RemoveProps = {
  wish: OwnWish;
  onRemoving: (isRemoving: boolean) => void;
  onRemoved: () => void;
};

function Remove({ wish, onRemoving, onRemoved }: RemoveProps) {
  const navigate = useNavigate();
  const withdraw = useMutation(api.owner.wishes.withdraw);
  const { asking, opener, ask, close } = useQuestion();
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function remove() {
    setRemoving(true);
    onRemoving(true);
    setProblem(null);
    try {
      await withdraw({ wishId: wish.id, revision: wish.revision });
      onRemoved();
      void navigate("../..", { relative: "path", replace: true, state: { removed: wish.title } });
    } catch (error) {
      setRemoving(false);
      onRemoving(false);
      close();
      setProblem(refusalOf(error) === "conflict" ? m.changed_while_removing() : explain(error));
    }
  }
  return (
    <div>
      {asking ? (
        <Question
          question={m.remove_question()}
          // Always the same words. A different warning for a chosen gift would give it away.
          consequence={m.remove_consequence()}
          yes={m.remove_yes()}
          busy={removing}
          onYes={() => void remove()}
          onNo={close}
        />
      ) : (
        <Button ref={opener} look="plain" className="-ml-2" onClick={ask}>
          <Icon name="remove" />
          {m.remove_this()}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}

function KindField(props: { value: Kind; locked: boolean; onChange: (kind: Kind) => void }) {
  const kinds = [
    { kind: "exact", name: m.exact(), hint: m.exact_hint() },
    { kind: "any_one", name: m.any_one(), hint: m.any_one_hint() },
    { kind: "similar", name: m.similar(), hint: m.similar_hint() },
    { kind: "surprise", name: m.surprise(), hint: m.surprise_hint() },
    { kind: "experience", name: m.experience(), hint: m.experience_hint() },
    { kind: "contribution", name: m.contribution(), hint: m.contribution_hint() },
  ] as const;
  const hintId = useId();
  return (
    <fieldset disabled={props.locked} aria-describedby={hintId}>
      <legend className="font-bold">{m.kind_question()}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {kinds.map(({ kind, name }) => (
          <label
            key={kind}
            className="relative flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border-2 border-edge bg-surface px-3.5 font-bold hover:border-accent has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-[:disabled:not(:checked)]:hidden"
          >
            <input
              type="radio"
              name="kind"
              // As large as its label, so that screen readers on phones can find and outline it.
              className="absolute inset-0 cursor-[inherit] opacity-0"
              checked={props.value === kind}
              onChange={() => props.onChange(kind)}
            />
            {/* In the same place, so that choosing one doesn't push the others aside. */}
            <Icon
              name={props.value === kind ? "check" : kindIcon[kind]}
              // On a narrow phone only the chosen one has one, in its corner and not beside its name.
              className={`size-4.5 max-[22.5rem]:absolute max-[22.5rem]:-top-2 max-[22.5rem]:-right-2 max-[22.5rem]:size-5 max-[22.5rem]:rounded-full max-[22.5rem]:bg-accent max-[22.5rem]:p-0.5 max-[22.5rem]:ring-2 max-[22.5rem]:ring-canvas min-[22.5rem]:-ml-0.5 ${props.value === kind ? "" : "max-[22.5rem]:hidden"}`}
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
