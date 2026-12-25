import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";
import { buttonStyle } from "../ui/Button.tsx";
import { formatDate } from "./dates.ts";
import { Ideas } from "./Ideas.tsx";
import { Links } from "./Links.tsx";
import { Loading, Screen } from "./Screen.tsx";

export type OwnList = NonNullable<FunctionReturnType<typeof api.owner.lists.get>>;
export type OwnWish = OwnList["wishes"][number];

export function Missing() {
  return (
    <Screen title={m.not_found_title()} intro={m.gone()}>
      <Link to="/lists" className={buttonStyle("primary", "mt-6")}>
        {m.my_lists()}
      </Link>
    </Screen>
  );
}

/** Editing a list. Nothing here can show that a gift was chosen, because the data never says so. */
export function ListPage() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const links = useQuery(api.owner.shares.forList, { listId: listId! });
  const batches = useQuery(api.owner.imports.unfinished, { listId: listId! });
  // Together, so that the ideas do not jump when the rest arrives.
  if (list === undefined || links === undefined || batches === undefined) return <Loading />;
  if (list === null) return <Missing />;

  const { title, profileName, occasionDate } = list;
  const date = occasionDate && ` · ${formatDate(occasionDate, getLocale())}`;
  return (
    <Screen title={title} intro={`${m.for_person({ name: profileName })}${date ?? ""}`}>
      <Link to="edit" className={buttonStyle("quiet", "mt-1 -ml-2")}>
        {m.edit_list()}
      </Link>
      <Links list={list} links={links} />
      <Ideas key={list.id} list={list} batches={batches} />
    </Screen>
  );
}
