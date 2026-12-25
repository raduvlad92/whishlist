import { useConvexAuth, useMutation } from "convex/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { readPaste } from "../../shared/paste.ts";
import { DEFAULT_THEME } from "../../shared/themes.ts";
import { firstWishes, pastedText } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Cover } from "../ui/Cover.tsx";
import { Field } from "../ui/Field.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Parcel } from "../ui/Parcel.tsx";
import { likelyCurrency } from "./currency.ts";
import {
  discardDraft,
  type Draft,
  emptyDraft,
  isEmpty,
  readDraft,
  saveAfterSignIn,
  takeResume,
  writeDraft,
} from "./draft.ts";
import { column, Notice, Screen, useScreenHeading } from "./Screen.tsx";
import { useForm } from "./useForm.ts";

/** Names become ideas at once. Links say little about what they lead to, so they get checked. */
function readIdeas({ ideas }: Draft) {
  const lines = ideas
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const hasLink = (line: string) => readPaste(line).some(({ url }) => url);
  return {
    names: lines.filter((line) => !hasLink(line)),
    links: lines.filter(hasLink).join("\n"),
  };
}

/** The start page. Organisers who are signed in have no more use for it. */
export function Home() {
  const { isAuthenticated } = useConvexAuth();
  const [draft] = useState(readDraft);
  if (isAuthenticated) return <Navigate to={draft ? "/lists/new" : "/lists"} replace />;
  return <Welcome />;
}

/** Starting another list. */
export function StartList() {
  return (
    <Screen title={m.start_list()} back={{ to: "/lists", label: m.my_lists() }}>
      <div className="mt-6">
        <DraftForm />
      </div>
    </Screen>
  );
}

function Welcome() {
  const heading = useScreenHeading(m.home_title());
  return (
    <main>
      <div className="mx-auto mt-2 max-w-5xl items-stretch gap-10 lg:mt-5 lg:grid lg:grid-cols-[4fr_5fr] lg:px-6">
        <Cover
          headingRef={heading}
          title={m.home_title()}
          greeting={m.home_body()}
          className="lg:rounded-md lg:[--x:4.75rem] lg:[--y:7rem]"
        />
        <div className="px-4 pt-6 sm:px-6 lg:px-0 lg:pt-0">
          <DraftForm />
        </div>
      </div>
      <section aria-labelledby="how" className={`${column} mt-12 pb-8`}>
        <h2 id="how" className="text-2xl font-extrabold">
          {m.how_title()}
        </h2>
        <ol className="mt-5 grid gap-6 sm:grid-cols-3 sm:gap-8">
          <Step title={m.how_ideas()} text={m.how_ideas_body()}>
            <svg
              aria-hidden
              viewBox="0 0 56 56"
              className="size-14 shrink-0 rounded-sm border-2 border-line bg-surface fill-none stroke-accent stroke-3"
              strokeLinecap="round"
            >
              <path d="M12 17c5-3 7 3 12 0s7 3 12 0M12 28c4-3 6 3 10 0s8 3 12 0 6 1 9 0M12 39c5-3 7 3 13 0" />
            </svg>
          </Step>
          <Step title={m.how_link()} text={m.how_link_body()}>
            <span className="grid size-14 shrink-0 place-items-center rounded-sm bg-accent text-on-accent">
              <Icon name="share" className="size-7" />
            </span>
          </Step>
          <Step title={m.how_once()} text={m.how_once_body()}>
            <Parcel />
          </Step>
        </ol>
      </section>
    </main>
  );
}

function Step(props: { title: string; text: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 sm:block">
      {props.children}
      <div className="sm:mt-3">
        <h3 className="text-xl font-extrabold">{props.title}</h3>
        <p className="mt-1 text-muted">{props.text}</p>
      </div>
    </li>
  );
}

/** Starting a list. Works without an account, and keeps what was typed in this browser. */
export function DraftForm() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const navigate = useNavigate();
  const ensure = useMutation(api.owner.account.ensure);
  const create = useMutation(api.owner.lists.create);
  const startCheck = useMutation(api.owner.imports.start);
  const [draft, setDraft] = useState(() => readDraft() ?? emptyDraft());
  const [kept, setKept] = useState(true);

  const { names, links } = readIdeas(draft);
  const isShort = firstWishes.safeParse(names).success && pastedText.safeParse(links).success;
  const errors = {
    profileName: draft.profileName.trim() ? undefined : m.profile_name_missing(),
    title: draft.title.trim() ? undefined : m.title_missing(),
    ideas: isShort ? undefined : m.ideas_too_long(),
  };
  const valid = !errors.profileName && !errors.title && !errors.ideas;

  const change = (fields: Partial<Draft>) => {
    const next = { ...draft, ...fields, savedAt: Date.now() };
    setDraft(next);
    if (isEmpty(next)) discardDraft();
    else setKept(writeDraft(next));
  };
  const discard = () => {
    discardDraft();
    setDraft(emptyDraft());
  };

  const { form, submit, run, showErrors, saving, problem } = useForm(valid, async () => {
    if (!isAuthenticated) {
      saveAfterSignIn(draft);
      return void navigate("/sign-in", { state: { next: "/lists/new" } });
    }
    await ensure();
    const { title, profileName, key: draftKey } = draft;
    const currency = likelyCurrency();
    const list = { title, profileName, currency, occasionDate: null, theme: DEFAULT_THEME };
    // Both can be repeated safely, in case only the first one goes through.
    const listId = await create({ draftKey, list, wishes: names });
    const batchId = links && (await startCheck({ listId, draftKey, text: links }));
    // Only now is it safe to let go of the copy in this browser.
    discardDraft();
    void navigate(batchId ? `/lists/${listId}/paste/${batchId}` : `/lists/${listId}`);
  });

  const resumed = useRef(false);
  useEffect(() => {
    if (!isAuthenticated || resumed.current || isEmpty(draft)) return;
    resumed.current = true;
    if (takeResume(draft)) void run();
  });

  // Without storage, leaving the page is the one way to lose what was typed.
  const atRisk = !kept && !isEmpty(draft) && !saving;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [atRisk]);

  return (
    <>
      <form
        ref={form}
        onSubmit={submit}
        noValidate
        className="grid gap-5 rounded-md bg-surface p-5 shadow-sheet sm:p-6"
      >
        <Field
          label={m.profile_name()}
          hint={m.profile_name_hint()}
          error={showErrors ? errors.profileName : undefined}
        >
          {(control) => (
            <input
              {...control}
              value={draft.profileName}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => change({ profileName: event.target.value })}
            />
          )}
        </Field>
        <Field
          label={m.list_title()}
          hint={m.list_title_hint()}
          error={showErrors ? errors.title : undefined}
        >
          {(control) => (
            <input
              {...control}
              value={draft.title}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => change({ title: event.target.value })}
            />
          )}
        </Field>
        <Field
          label={m.first_ideas()}
          hint={m.first_ideas_hint()}
          error={showErrors ? errors.ideas : undefined}
        >
          {(control) => (
            <textarea
              {...control}
              rows={4}
              value={draft.ideas}
              onChange={(event) => change({ ideas: event.target.value })}
            />
          )}
        </Field>
        <Button type="submit" disabled={saving || isLoading}>
          {saving ? m.saving() : isAuthenticated ? m.save_list() : m.sign_in_to_save()}
        </Button>
        {!isEmpty(draft) && (
          <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-2 text-muted">
            <p>{kept ? m.draft_kept() : m.draft_not_kept()}</p>
            <Button look="plain" className="-mx-2" onClick={discard}>
              {m.discard()}
            </Button>
          </div>
        )}
      </form>
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}
