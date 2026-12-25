import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Field } from "../ui/Field.tsx";
import { CurrencyField, FormFooter } from "./FormParts.tsx";
import { Missing, type OwnList } from "./ListPage.tsx";
import { Loading, Screen } from "./Screen.tsx";
import { ThemeField } from "./ThemeField.tsx";
import { useForm } from "./useForm.ts";

export function ListSettings() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  if (list === undefined) return <Loading />;
  return list ? <ListForm list={list} /> : <Missing />;
}

const fieldsOf = ({ title, profileName, currency, occasionDate, theme }: OwnList) => ({
  title,
  profileName,
  currency,
  occasionDate,
  theme,
});

function ListForm({ list }: { list: OwnList }) {
  const navigate = useNavigate();
  const update = useMutation(api.owner.lists.update);
  const [fields, setFields] = useState(() => fieldsOf(list));
  const [revision, setRevision] = useState(list.revision);
  const change = (changed: Partial<typeof fields>) => setFields({ ...fields, ...changed });

  const errors = {
    title: fields.title.trim() ? undefined : m.title_missing(),
    profileName: fields.profileName.trim() ? undefined : m.profile_name_missing(),
  };
  const { form, submit, showErrors, dismissConflict, ...status } = useForm(
    !errors.title && !errors.profileName,
    async () => {
      // Saving again after being told about a conflict means "use mine".
      const base = status.conflict ? list.revision : revision;
      await update({ listId: list.id, revision: base, list: fields });
      void navigate(`/lists/${list.id}`);
    },
  );
  const reload = () => {
    setFields(fieldsOf(list));
    setRevision(list.revision);
    dismissConflict();
  };

  return (
    <Screen title={m.edit_list()} back={{ to: `/lists/${list.id}`, label: list.title }}>
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <Field label={m.list_title()} error={showErrors ? errors.title : undefined}>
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
        <CurrencyField value={fields.currency} onChange={(currency) => change({ currency })} />
        <ThemeField value={fields.theme} onChange={(theme) => change({ theme })} />
        <FormFooter {...status} onReload={reload} back={`/lists/${list.id}`} />
      </form>
    </Screen>
  );
}
