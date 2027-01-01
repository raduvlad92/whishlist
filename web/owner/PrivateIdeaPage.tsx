import { useMutation, useQuery } from "convex/react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { AmountField } from "../ui/AmountField.tsx";
import { Field } from "../ui/Field.tsx";
import { likelyCurrency } from "./currency.ts";
import { CurrencyField, FormFooter } from "./FormParts.tsx";
import { useKept } from "./kept.ts";
import { PersonField } from "./PersonField.tsx";
import { PictureField } from "./PictureField.tsx";
import {
  type PrivateFields,
  privateFieldsOf,
  privateWithProduct,
  type PrivateIdea,
  readPrivateFields,
} from "./privateIdea.ts";
import { MissingPrivateIdea, PRIVATE_IDEAS } from "./PrivateIdeas.tsx";
import { usePrivateReading } from "./reading.ts";
import { Loading, Screen, Unsaved } from "./Screen.tsx";
import { TagsField } from "./TagsField.tsx";
import { useForm } from "./useForm.ts";
import { type PictureDraft, usePicture } from "./usePicture.ts";
import { ShopPage, useShopPages } from "./useShopPages.tsx";
import { forgetView } from "./views.ts";
import { shownAs } from "./wishForm.ts";

/** Saves something for a person, or edits the idea that the address names. */
export function PrivateIdeaPage() {
  const { ideaId } = useParams();
  const saved = useQuery(api.owner.privateIdeas.mine);
  const reading = usePrivateReading();
  if (!saved || !reading) return <Loading />;
  const idea = saved.ideas.find(({ id }) => id === ideaId) ?? null;
  if (ideaId && !idea) return <MissingPrivateIdea />;
  return <Editor idea={idea} readAs={idea && reading.read(idea.title)} {...saved} />;
}

type Draft = PictureDraft & { fields: PrivateFields; revision: number };
type Props = {
  idea: PrivateIdea | null;
  /** What it is called in the language of the organiser. Here they edit the original. */
  readAs: string | null;
  ideas: PrivateIdea[];
  people: string[];
};

function Editor({ idea, readAs, ideas, people }: Props) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.privateIdeas.add);
  const update = useMutation(api.owner.privateIdeas.update);
  const currency = ideas.find(({ price }) => price)?.price?.currency ?? likelyCurrency();
  const kept = useKept<Draft>(`private ${idea?.id ?? "new"}`, () => ({
    fields: privateFieldsOf(idea, currency),
    revision: idea?.revision ?? 0,
  }));
  const { fields, revision } = kept.value;
  const change = (changed: Partial<PrivateFields>) =>
    kept.change({ ...kept.value, fields: { ...fields, ...changed } });
  const picture = usePicture(kept, idea?.picture ?? null);
  const shops = useShopPages(picture, (_, link, product) =>
    kept.amend((draft) => ({ ...draft, fields: privateWithProduct(draft.fields, link, product) })),
  );
  const page = shops.rowFor("link");

  const { idea: input, errors } = readPrivateFields(fields);
  const { form, submit, showErrors, dismissConflict, ...status } = useForm(
    input !== null,
    async () => {
      if (!input) return;
      if (idea) {
        // Saving again after being told about a conflict means "use mine".
        const base = status.conflict ? idea.revision : revision;
        const edit = { ideaId: idea.id, revision: base, idea: input };
        await picture.saveWith((pictureId) => update({ ...edit, pictureId }));
      } else {
        await picture.saveWith((pictureId) => add({ idea: input, pictureId }));
        forgetView(PRIVATE_IDEAS);
      }
      kept.forget();
      void navigate("/private");
    },
  );
  const reload = () => {
    picture.stop();
    kept.restart();
    dismissConflict();
  };
  const shown = showErrors ? errors : {};

  return (
    <Screen
      title={idea ? m.edit_idea_title() : m.add_private_idea()}
      intro={m.private_intro()}
      back={{ to: "/private", label: m.private_ideas() }}
    >
      {kept.wasKept && <Unsaved onDiscard={reload} />}
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <PersonField
          value={fields.profileName}
          people={people}
          error={shown.profileName}
          onChange={(profileName) => change({ profileName })}
        />
        <Field
          label={m.idea_title()}
          example={m.private_title_hint()}
          hint={shownAs(readAs, idea, fields)}
          error={shown.title}
        >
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
        <div>
          <Field label={m.shop_link_optional()} error={shown.url}>
            {(control) => (
              <input
                {...control}
                type="url"
                value={fields.url}
                autoComplete="off"
                onChange={({ target }) => {
                  change({ url: target.value });
                  page.typed(target.value, fields.url);
                }}
                onBlur={() => page.left(fields.url, idea?.url)}
              />
            )}
          </Field>
          <ShopPage
            url={fields.url}
            row={page}
            isLacking={!fields.title || !fields.amount || !picture.shown}
          />
        </div>
        <Field label={m.private_note()} hint={m.private_note_hint()}>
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
          hint={m.private_picture_hint()}
          onAnother={shops.another}
          title={fields.title.trim() || "…"}
        />
        <Field label={m.details()} example={m.details_hint()}>
          {(control) => (
            <input
              {...control}
              value={fields.details}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => change({ details: event.target.value })}
            />
          )}
        </Field>
        <div className="grid items-start gap-4 sm:grid-cols-[1fr_9rem]">
          <AmountField
            label={m.private_price({ currency: fields.currency })}
            error={shown.amount}
            value={fields.amount}
            onChange={(amount) => change({ amount })}
          />
          <CurrencyField
            value={fields.currency}
            onChange={(value) => change({ currency: value })}
          />
        </div>
        <Field label={m.occasion_date()}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={fields.date}
              onChange={(event) => change({ date: event.target.value })}
            />
          )}
        </Field>
        <TagsField
          value={fields.tags}
          known={ideas.flatMap(({ tags }) => tags)}
          error={shown.tags}
          onChange={(tags) => change({ tags })}
        />
        <FormFooter {...status} onReload={reload} back="/private" onCancel={kept.forget} />
      </form>
    </Screen>
  );
}
