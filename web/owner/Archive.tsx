import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { ListCards } from "./ListCards.tsx";
import { Loading, Screen } from "./Screen.tsx";

export function Archive() {
  const lists = useQuery(api.owner.lists.archived);
  if (!lists) return <Loading />;
  const intro = lists.length > 0 ? m.archive_intro() : m.archive_empty();
  return (
    <Screen
      title={m.archived_lists()}
      intro={intro}
      back={{ to: "/lists", label: m.my_lists() }}
      isWide
    >
      <ListCards lists={lists} />
    </Screen>
  );
}
