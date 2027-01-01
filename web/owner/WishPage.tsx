import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { TERMS } from "../../shared/kinds.ts";
import type { OpenText } from "../../shared/productPage.ts";
import { productPage } from "../../shared/shops.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Fold } from "../ui/Fold.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Question, useQuestion } from "../ui/Question.tsx";
import { Switch } from "../ui/Switch.tsx";
import { priceSummary } from "../ui/words.ts";
import { Audience, answersFor, effectOf, explicit } from "./Audience.tsx";
import { CopiesField } from "./CopiesField.tsx";
import { CurrencyField, FormFooter } from "./FormParts.tsx";
import { KindField } from "./KindField.tsx";
import { useKept } from "./kept.ts";
import { hasEnded, type OwnLink } from "./Links.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { decideAbout, startWith } from "./newIdeas.ts";
import { OptionEditor } from "./OptionEditor.tsx";
import { Panel } from "./Panel.tsx";
import { PictureTile } from "./PictureField.tsx";
import type { Copied } from "./privateIdea.ts";
import { useListReading } from "./reading.ts";
import { explain, refusalOf } from "./refusals.ts";
import { Loading, Notice, Screen, Unsaved } from "./Screen.tsx";
import { TagsField } from "./TagsField.tsx";
import { TermField } from "./TermField.tsx";
import { useForm } from "./useForm.ts";
import { usePicture } from "./usePicture.ts";
import { useShopPages } from "./useShopPages.tsx";
import { forgetView } from "./views.ts";
import {
  canRepeat,
  type Draft,
  draftOf,
  fieldsFrom,
  fieldsOf,
  linkIn,
  readFields,
  shownAs,
  type WishFields,
  withKind,
  withLink,
  withProduct,
  withTitleFrom,
} from "./wishForm.ts";

/** Adds an idea, or shows the one that the address names, with everything that can be done to it. */
export function WishPage() {
  const { listId, wishId } = useParams();
  const { state } = useLocation() as { state: State };
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const links = useQuery(api.owner.shares.forList, { listId: listId! });
  const showing = useQuery(api.owner.shares.forWish, wishId ? { wishId } : "skip");
  const reading = useListReading(listId!);
  const [isLeaving, setIsLeaving] = useState(false);
  if (list === undefined || links === undefined || !reading) return <Loading />;
  if (list === null) return <Missing />;
  if (!wishId) {
    // Whoever brings the page of a shop may only want to fill in what an idea is still lacking.
    const known = state?.open && list.wishes.find((idea) => rowWith(idea.options, state.url));
    if (known) {
      return <Navigate to={`/lists/${list.id}/wishes/${known.id}`} state={state} replace />;
    }
    return <WishEditor list={list} links={links} showing={[]} wish={null} readAs={null} />;
  }
  if (showing === undefined) return <Loading />;
  const wish = list.wishes.find(({ id }) => id === wishId);
  // It is gone from the list a moment before the page changes.
  if (!wish) return isLeaving ? <Loading /> : <Missing />;
  const all = { list, links, showing, wish, readAs: reading.read(wish.title) };
  return <WishEditor {...all} onLeaving={setIsLeaving} />;
}

type EditorProps = {
  list: OwnList;
  links: OwnLink[];
  /** What was approved for each link that shows this idea. */
  showing: FunctionReturnType<typeof api.owner.shares.forWish>;
  wish: OwnWish | null;
  /** What it is called in the language of the organiser. Here they edit the original. */
  readAs: string | null;
  /** Called before the idea can be gone, and again if it stays. */
  onLeaving?: (isLeaving: boolean) => void;
};

/**
 * What was taken along: from a private idea, from the field on the page of the list, or from the
 * page of a shop that they had open, see web/owner/openPage.ts.
 */
type State = { copied?: Copied; title?: string; url?: string; open?: OpenText } | null;

/** Where an idea links to this page already. */
function rowWith<Row extends { url: string }>(options: { offers: Row[] }[], url = "") {
  const address = productPage(url)?.address;
  const rows = options.flatMap(({ offers }) => offers);
  return address ? rows.find((row) => productPage(row.url)?.address === address) : undefined;
}

/**
 * An idea, arranged as everyone else sees it: its picture, and beside it the name, the shop and the
 * price. What most people leave alone follows below, as one line each.
 */
function WishEditor({ list, links, showing, wish, readAs, onLeaving = () => {} }: EditorProps) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.wishes.add);
  const update = useMutation(api.owner.wishes.update);
  const { state } = useLocation() as { state: State };
  const copied = (!wish && state?.copied) || null;
  const { title = "", url = "", open } = (!wish || state?.open ? state : null) ?? {};
  // Whatever was taken along starts a form of its own, and never continues an earlier one.
  const form = wish
    ? draftOf(wish)
    : copied
      ? `copy ${list.id}`
      : `new idea ${list.id} ${title} ${url}`;
  const kept = useKept<Draft>(form, () => {
    const fields = copied ? fieldsFrom(copied, list.currency) : fieldsOf(wish, list.currency);
    return {
      fields: wish ? fields : withLink({ ...fields, ...(title && { title }) }, url),
      revision: wish?.revision ?? 0,
      ...(copied && { picture: copied.picture }),
    };
  });
  const { fields, revision, links: choices = {} } = kept.value;
  /** What a shop has just filled in: names of fields, and keys of rows with a price. */
  const [filled, setFilled] = useState<string[]>([]);
  const setFields = (changed: WishFields) => {
    setFilled([]);
    kept.change({ ...kept.value, fields: changed });
  };
  const change = (changed: Partial<WishFields>) => setFields({ ...fields, ...changed });
  const picture = usePicture(kept, wish?.picture ?? null);
  const amend = (how: (fields: WishFields) => WishFields) =>
    kept.amend((draft) => {
      const changed = how(draft.fields);
      if (changed === draft.fields) return draft;
      setFilled(newIn(draft.fields, changed));
      return { ...draft, fields: changed };
    });
  const shops = useShopPages(
    picture,
    (key, link, product) =>
      amend((latest) => withProduct(latest, key, link, product, Date.now())),
    (key, link) => amend((latest) => withTitleFrom(latest, key, link)),
  );
  const firstOffer = fields.options[0]!.offers[0]!;
  const openFirst = useRef(() => {
    const row = rowWith(fields.options, url) ?? firstOffer;
    shops.rowFor(row.key).open(row.url, open);
  });
  useEffect(() => {
    if (url && !kept.wasKept) openFirst.current();
    // Only when the page appears.
  }, []);

  const { wish: read, errors } = readFields(fields);
  // People may have pledged for this target, so it has a page of its own.
  const hasFixedTarget =
    wish?.wasShared && wish.kind === "contribution" && fields.kind === "contribution";
  const input = read && (hasFixedTarget ? { ...read, options: wish.options } : read);
  const working = links.filter((link) => !hasEnded(link));
  const about = { wish, edited: input, links: working, showing, choices };
  const {
    form: element,
    submit,
    showErrors,
    dismissConflict,
    ...status
  } = useForm(input !== null, async () => {
    if (!input) return;
    let saved: OwnWish["id"];
    if (wish) {
      // Saving again after being told about a conflict means "use mine".
      const base = status.conflict ? wish.revision : revision;
      const edit = { wishId: wish.id, revision: base, wish: input, links: answersFor(about) };
      onLeaving(true);
      try {
        saved = await picture.saveWith((pictureId) => update({ ...edit, pictureId }));
      } catch (error) {
        onLeaving(false);
        throw error;
      }
    } else {
      startWith(list);
      const added = { listId: list.id, wish: input, links: explicit(about) };
      saved = await picture.saveWith((pictureId) => add({ ...added, pictureId }));
      // Who can see it was on this page already, so the next one doesn't ask.
      if (working.length > 0) decideAbout(list, [{ id: saved }]);
      forgetView(list.id);
    }
    kept.forget();
    void navigate(`/lists/${list.id}`, { state: { saved } });
  });
  const reload = () => {
    picture.stop();
    kept.restart();
    dismissConflict();
  };

  const effect = wish?.wasShared && input && effectOf(about);
  const isLacking = !fields.title || !fields.options[0]!.amount || !picture.shown;
  return (
    <Screen
      title={
        copied
          ? m.copy_review_title()
          : wish
            ? m.edit_idea_title()
            : m.add_idea_title({ name: list.profileName })
      }
      back={{ to: `/lists/${list.id}`, label: list.title }}
      isWide
    >
      {kept.wasKept && <Unsaved onDiscard={reload} />}
      <form ref={element} onSubmit={submit} noValidate className="mt-4 grid gap-5">
        <div className="grid overflow-hidden rounded-md bg-surface shadow-sheet lg:grid-cols-[20rem_minmax(0,1fr)]">
          <PictureTile
            choice={picture}
            onAnother={shops.another}
            title={fields.title.trim() || "…"}
            isLooking={fields.options.some(({ offers }) =>
              offers.some(({ key, url }) => shops.rowFor(key).isLooking(url)),
            )}
          />
          <div className="grid content-start gap-4 p-4 sm:p-6">
            <Field
              label={m.idea_title()}
              example={m.sample_idea()}
              hint={shownAs(readAs, wish, fields)}
              error={showErrors ? errors.title : undefined}
              isFilled={filled.includes("title")}
            >
              {(control) => (
                <input
                  {...control}
                  className="text-lg font-bold"
                  value={fields.title}
                  maxLength={120}
                  autoComplete="off"
                  onChange={({ target }) => {
                    const link = linkIn(fields, target.value);
                    if (!link) return change({ title: target.value });
                    // A link is no name, but it leads to one.
                    setFields(withLink(fields, link));
                    shops.rowFor(firstOffer.key).open(link);
                  }}
                />
              )}
            </Field>
            <KindField value={fields.kind} onChange={(kind) => setFields(withKind(fields, kind))} />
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
                filled={filled}
                isNew={!wish && fields.options.every((one) => one.offers.every(({ url }) => !url))}
                isLacking={isLacking}
                onChange={change}
              />
            )}
            <Field
              label={m.note()}
              example={m.note_hint()}
              icon="note"
              isFilled={filled.includes("note")}
            >
              {(control) => (
                <textarea
                  {...control}
                  rows={2}
                  maxLength={1000}
                  value={fields.note}
                  onChange={(event) => change({ note: event.target.value })}
                />
              )}
            </Field>
          </div>
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Panel>
            {canRepeat(fields.kind) && (
              <CopiesField value={fields.copies} onChange={(copies) => change({ copies })} />
            )}
            <Switch
              icon={fields.mostWanted ? "star" : "star_empty"}
              title={m.most_wanted()}
              checked={fields.mostWanted}
              onChange={() => change({ mostWanted: !fields.mostWanted })}
            />
            <Fold
              icon="sliders"
              title={m.more_settings()}
              hint={[
                fields.kind === "exact" && fields.options[0]!.label,
                fields.tags,
                fields.currency !== list.currency && fields.currency,
              ]
                .filter(Boolean)
                .join(" · ")}
              hasProblem={showErrors && errors.tags !== undefined}
            >
              {fields.kind === "exact" && (
                <Field label={m.details()} example={m.details_hint()}>
                  {(control) => (
                    <input
                      {...control}
                      value={fields.options[0]!.label}
                      maxLength={120}
                      autoComplete="off"
                      onChange={({ target: { value: label } }) => {
                        const [first, ...others] = fields.options;
                        change({ options: [{ ...first!, label }, ...others] });
                      }}
                    />
                  )}
                </Field>
              )}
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
            </Fold>
          </Panel>
          <div className="grid gap-3">
            <Audience
              {...about}
              fields={fields}
              onChange={(links) => kept.change({ ...kept.value, links })}
            />
            {wish && (
              <Remove
                wish={wish}
                readAs={readAs ?? wish.title}
                onRemoving={onLeaving}
                onRemoved={kept.forget}
              />
            )}
          </div>
        </div>
        {/* The same words whether or not somebody did choose it. */}
        <p role="status" className="flex gap-2 font-medium empty:hidden">
          {effect && (
            <>
              <Icon name="people" className="size-5 text-accent" />
              <span>{effect === "new" ? m.edit_replaces() : m.edit_tells()}</span>
            </>
          )}
        </p>
        <FormFooter
          {...status}
          onReload={reload}
          back={copied ? "/private" : `/lists/${list.id}`}
          onCancel={kept.forget}
        />
      </form>
    </Screen>
  );
}

/** What is there now and was not before. */
function newIn(before: WishFields, now: WishFields): string[] {
  const rows = now.options.filter(({ key, amount }) => {
    const old = before.options.find((row) => row.key === key);
    return amount && amount !== old?.amount;
  });
  return [
    ...(now.title !== before.title ? ["title"] : []),
    ...(now.note !== before.note ? ["note"] : []),
    ...rows.map(({ key }) => key),
  ];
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

type RemoveProps = {
  wish: OwnWish;
  readAs: string;
  onRemoving: (isRemoving: boolean) => void;
  onRemoved: () => void;
};

function Remove({ wish, readAs, onRemoving, onRemoved }: RemoveProps) {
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
      void navigate("../..", { relative: "path", replace: true, state: { removed: readAs } });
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
