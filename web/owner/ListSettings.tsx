import { useMutation, useQuery } from "convex/react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Field } from "../ui/Field.tsx";
import { COVER } from "../ui/PictureView.tsx";
import { CurrencyField, FormFooter } from "./FormParts.tsx";
import { useKept } from "./kept.ts";
import { Missing, type OwnList } from "./ListPage.tsx";
import { useTriedLook } from "./Look.tsx";
import { PictureField } from "./PictureField.tsx";
import { Loading, Screen, Unsaved } from "./Screen.tsx";
import { ThemeField } from "./ThemeField.tsx";
import { useForm } from "./useForm.ts";
import { type PictureDraft, usePicture } from "./usePicture.ts";

export function ListSettings() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  if (list === undefined) return <Loading />;
  return list ? <ListForm list={list} /> : <Missing />;
}

const fieldsOf = (list: OwnList) => {
  const { title, profileName, currency, occasionDate, theme, revision } = list;
  return { fields: { title, profileName, currency, occasionDate, theme }, revision };
};

type Draft = PictureDraft & ReturnType<typeof fieldsOf>;

function ListForm({ list }: { list: OwnList }) {
  const navigate = useNavigate();
  const update = useMutation(api.owner.lists.update);
  const kept = useKept<Draft>(`list ${list.id}`, () => fieldsOf(list));
  const { fields, revision } = kept.value;
  const change = (changed: Partial<typeof fields>) =>
    kept.change({ ...kept.value, fields: { ...fields, ...changed } });
  const cover = usePicture(kept, list.cover);
  // The page itself shows what a look does.
  useTriedLook(fields.theme);

  const errors = {
    title: fields.title.trim() ? undefined : m.title_missing(),
    profileName: fields.profileName.trim() ? undefined : m.profile_name_missing(),
  };
  const { form, submit, showErrors, dismissConflict, ...status } = useForm(
    !errors.title && !errors.profileName,
    async () => {
      // Saving again after being told about a conflict means "use mine".
      const base = status.conflict ? list.revision : revision;
      const edit = { listId: list.id, revision: base, list: fields };
      await cover.saveWith((coverId) => update({ ...edit, coverId }));
      kept.forget();
      void navigate(`/lists/${list.id}`);
    },
  );
  const reload = () => {
    cover.stop();
    kept.restart();
    dismissConflict();
  };

  return (
    <Screen title={m.edit_list()} back={{ to: `/lists/${list.id}`, label: list.title }}>
      {kept.wasKept && <Unsaved onDiscard={reload} />}
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <Field label={m.list_title()} example={m.list_title_hint()} error={showErrors ? errors.title : undefined}>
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
        <Field
          label={m.profile_name()}
          hint={m.profile_name_hint()}
          error={showErrors ? errors.profileName : undefined}
        >
          {(control) => (
            <input
              {...control}
              value={fields.profileName}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => change({ profileName: event.target.value })}
            />
          )}
        </Field>
        <Field label={m.occasion_date()}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={fields.occasionDate ?? ""}
              onChange={(event) => change({ occasionDate: event.target.value || null })}
            />
          )}
        </Field>
        <ThemeField value={fields.theme} onChange={(theme) => change({ theme })} />
        <PictureField
          label={m.cover()}
          hint={m.cover_hint()}
          choice={cover}
          title={fields.title.trim() || "…"}
          look={`${COVER} max-w-80`}
        />
        <CurrencyField value={fields.currency} onChange={(currency) => change({ currency })} />
        <FormFooter
          {...status}
          onReload={reload}
          back={`/lists/${list.id}`}
          onCancel={kept.forget}
        />
      </form>
    </Screen>
  );
}
