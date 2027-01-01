import { useQuery } from "convex/react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { isOpen } from "../../shared/lists.ts";
import { formatPrice } from "../../shared/money.ts";
import { shopHost } from "../../shared/shopLink.ts";
import type { Reader } from "../../shared/translations.ts";
import { m } from "../paraglide/messages.js";
import { regionalLocale } from "../ui/language.ts";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { Field } from "../ui/Field.tsx";
import type { OwnListSummary } from "./Lists.tsx";
import { OwnPicture } from "./OwnPicture.tsx";
import { type Copied, copyable, type PrivateIdea } from "./privateIdea.ts";
import { MissingPrivateIdea } from "./PrivateIdeas.tsx";
import { usePrivateReading } from "./reading.ts";
import { Loading, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";

/**
 * Choosing what a list may learn from a private idea. Nothing is saved here: the form for a new idea
 * opens with just that in it, and only what the organiser saves there is on the list.
 */
export function CopyPage() {
  const { ideaId } = useParams();
  const saved = useQuery(api.owner.privateIdeas.mine);
  const all = useQuery(api.owner.lists.mine);
  const reading = usePrivateReading();
  if (!saved || !all || !reading) return <Loading />;
  const idea = saved.ideas.find(({ id }) => id === ideaId);
  if (!idea) return <MissingPrivateIdea />;
  const lists = all.lists.filter(isOpen);
  if (lists.length === 0) {
    return (
      <Screen title={m.copy_to_list()} intro={m.no_open_lists()}>
        <Link to="/" className={buttonStyle("primary", "mt-6")}>
          {m.start_list()}
        </Link>
      </Screen>
    );
  }
  return <CopyForm idea={idea} lists={lists} read={reading.read} />;
}

type Props = { idea: PrivateIdea; lists: OwnListSummary[]; read: Reader };

/** Shows the idea the way the organiser reads it, but copies what was written. */
function CopyForm({ idea, lists, read }: Props) {
  const navigate = useNavigate();
  const [listId, setListId] = useState<string>(lists.length === 1 ? lists[0]!.id : "");
  // What they would spend is their own business, so the price has to be asked for.
  const [taken, setTaken] = useState<(keyof Copied)[]>(["title", "details", "url", "picture"]);
  const all = copyable(idea);
  const parts = [
    { key: "title", name: m.copy_name(), value: read(all.title) },
    { key: "details", name: m.copy_details(), value: read(all.details) },
    { key: "url", name: m.copy_link_part(), value: all.url && shopHost(all.url) },
    {
      key: "price",
      name: m.copy_price(),
      value: all.price && formatPrice(all.price, regionalLocale()),
    },
    {
      key: "picture",
      name: m.copy_picture(),
      value: all.picture && (
        <span className="mt-1 block">
          <OwnPicture picture={all.picture} size="small" alt="" />
        </span>
      ),
    },
  ] as const;
  const offered = parts.filter(({ value }) => value);

  const { form, submit, showErrors } = useForm(listId !== "", async () => {
    const copied: Copied = {
      title: taken.includes("title") ? all.title : "",
      details: taken.includes("details") ? all.details : "",
      url: taken.includes("url") ? all.url : "",
      price: taken.includes("price") ? all.price : null,
      picture: taken.includes("picture") ? all.picture : null,
    };
    void navigate(`/lists/${listId}/wishes/new`, { state: { copied } });
  });

  return (
    <Screen
      title={m.copy_to_list()}
      intro={m.copy_intro()}
      back={{ to: "/private", label: m.private_ideas() }}
    >
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-6">
        <Field
          label={m.copy_which_list()}
          error={showErrors && !listId ? m.copy_list_missing() : undefined}
        >
          {(control) => (
            <select {...control} value={listId} onChange={(event) => setListId(event.target.value)}>
              <option value="" disabled>
                {m.copy_choose_list()}
              </option>
              {lists.map(({ id, title, profileName }) => (
                <option key={id} value={id}>
                  {`${title} · ${m.for_person({ name: profileName })}`}
                </option>
              ))}
            </select>
          )}
        </Field>
        {offered.length > 0 && (
          <fieldset>
            <legend className="font-bold">{m.copy_what()}</legend>
            <div className="mt-1 grid gap-2">
              {offered.map(({ key, name, value }) => (
                <Choice
                  key={key}
                  type="checkbox"
                  title={name}
                  hint={value}
                  checked={taken.includes(key)}
                  onChange={() =>
                    setTaken(
                      taken.includes(key)
                        ? taken.filter((other) => other !== key)
                        : [...taken, key],
                    )
                  }
                />
              ))}
            </div>
          </fieldset>
        )}
        <p className="text-muted">{m.copy_stays()}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{m.copy_next()}</Button>
          <Link to="/private" className={buttonStyle("secondary")}>
            {m.cancel()}
          </Link>
        </div>
      </form>
    </Screen>
  );
}
