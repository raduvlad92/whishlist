import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { byRelevance, isOpen } from "../../shared/lists.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { today } from "./dates.ts";
import { ListCards } from "./ListCards.tsx";
import { keepOpenPage, readOpenPage } from "./openPage.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";

/** Comes before signing in, which would lose what is behind the "#". */
export function TakeOpenPage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  // Not in a layout effect. On the first page, the router would not notice the new address yet.
  useEffect(() => {
    if (!hash) return;
    keepOpenPage(hash);
    void navigate("/save", { replace: true });
  }, [hash, navigate]);
  return hash ? <Loading /> : <Outlet />;
}

/**
 * Where our button in the browser leads, see `shopButton`. Nothing happens with the page of the
 * shop until somebody has chosen a list here, because any website could have sent them.
 */
export function SavePage() {
  const mine = useQuery(api.owner.lists.mine);
  const [page] = useState(readOpenPage);
  const back = { to: "/lists", label: m.my_lists() };
  if (!page) {
    return (
      <Screen title={m.save_title()} back={back}>
        <Notice>{m.row_bad_link()}</Notice>
      </Screen>
    );
  }
  if (!mine) return <Loading />;
  const lists = byRelevance(mine.lists.filter(isOpen), today());
  const { link: url, ...open } = page;
  return (
    <Screen
      title={m.save_title()}
      intro={m.save_from({ shop: shopHost(url) })}
      back={back}
      isWide
    >
      {lists.length > 0 ? (
        <ListCards lists={lists} next={{ to: "/wishes/new", state: { url, open } }} />
      ) : (
        <Link to="/lists/new" className={buttonStyle("primary", "mt-6")}>
          {m.start_list()}
        </Link>
      )}
    </Screen>
  );
}
