import { useQuery } from "convex/react";
import { Link } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { ListCards } from "./ListCards.tsx";
import { Loading, Screen } from "./Screen.tsx";

export function Archive() {
  const lists = useQuery(api.owner.lists.archived);
  if (!lists) return <Loading />;
  const intro = lists.length > 0 ? m.archive_intro() : m.archive_empty();
  return (
    <Screen title={m.archived_lists()} intro={intro}>
      <ListCards lists={lists} />
      <Link to="/lists" className={buttonStyle("quiet", "mt-6 -ml-2")}>
        {m.back_to_my_lists()}
      </Link>
    </Screen>
  );
}
