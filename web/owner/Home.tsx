import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../convex/_generated/api.js";
import type { Currency } from "../../shared/money.ts";
import { firstWishes } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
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
import { Notice, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";

const ideasOf = ({ ideas }: Draft) =>
  ideas
    .split("\n")
    .map((idea) => idea.trim())
    .filter(Boolean);

/** Starting a list. Works without an account, and keeps what was typed in this browser. */
export function Home() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const navigate = useNavigate();
  const ensure = useMutation(api.owner.account.ensure);
  const create = useMutation(api.owner.lists.create);
  const [draft, setDraft] = useState(() => readDraft() ?? emptyDraft());
  const [kept, setKept] = useState(true);

  const errors = {
    profileName: draft.profileName.trim() ? undefined : m.profile_name_missing(),
    title: draft.title.trim() ? undefined : m.title_missing(),
    ideas: firstWishes.safeParse(ideasOf(draft)).success ? undefined : m.ideas_too_long(),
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
      return void navigate("/sign-in", { state: { next: "/" } });
    }
    await ensure();
    const { title, profileName } = draft;
    const list = { title, profileName, currency: likelyCurrency(), occasionDate: null };
    const listId = await create({ draftKey: draft.key, list, wishes: ideasOf(draft) });
    // Only now is it safe to let go of the copy in this browser.
    discardDraft();
    void navigate(`/lists/${listId}`);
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
    <Screen title={m.home_title()} intro={m.home_body()}>
      <form
        ref={form}
        onSubmit={submit}
        noValidate
        className="mt-8 grid gap-5 rounded-2xl border border-line bg-surface p-5"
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
        {!isEmpty(draft) && (
          <div className="flex flex-wrap items-center gap-x-2 text-muted">
            <p>{kept ? m.draft_kept() : m.draft_not_kept()}</p>
            <Button look="quiet" onClick={discard}>
              {m.discard()}
            </Button>
          </div>
        )}
        <Button type="submit" disabled={saving || isLoading}>
          {saving ? m.saving() : isAuthenticated ? m.save_list() : m.sign_in_to_save()}
        </Button>
      </form>
      {problem && <Notice>{problem}</Notice>}
    </Screen>
  );
}

/** A first guess that the organiser can change in the list's details. */
function likelyCurrency(): Currency {
  const language = navigator.language.toLowerCase();
  if (language.startsWith("ro")) return "RON";
  if (language === "en-gb") return "GBP";
  return language === "en-us" ? "USD" : "EUR";
}
