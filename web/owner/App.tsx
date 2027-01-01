import { useConvexAuth, useMutation } from "convex/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { LanguagePicker } from "../ui/LanguagePicker.tsx";
import { Parcel } from "../ui/Parcel.tsx";
import { PrivacyLink } from "../ui/PrivacyLink.tsx";
import { SignInForm, useSignOut } from "./auth.tsx";
import { recogniseBrowser } from "./browser.ts";
import { AccountPage } from "./AccountPage.tsx";
import { Archive } from "./Archive.tsx";
import { Boundary } from "./Boundary.tsx";
import { CopyListPage } from "./CopyListPage.tsx";
import { CopyPage } from "./CopyPage.tsx";
import { DeletedPage } from "./DeletedPage.tsx";
import { GiftsPage } from "./GiftsPage.tsx";
import { Home, StartList } from "./Home.tsx";
import { forgetEverything } from "./leave.ts";
import { LinkEditor } from "./LinkEditor.tsx";
import { LinkPage } from "./LinkPage.tsx";
import { ListPage } from "./ListPage.tsx";
import { ListSettings } from "./ListSettings.tsx";
import { Lists } from "./Lists.tsx";
import { Look } from "./Look.tsx";
import { NoRoomPage } from "./NoRoomPage.tsx";
import { OnlyOpen } from "./OnlyOpen.tsx";
import { PrivateIdeaPage } from "./PrivateIdeaPage.tsx";
import { PrivateIdeas } from "./PrivateIdeas.tsx";
import { ReviewPage } from "./ReviewPage.tsx";
import { OrderPage } from "./OrderPage.tsx";
import { TargetPage } from "./TargetPage.tsx";
import { column, Loading, NotFound, Screen } from "./Screen.tsx";
import { refusalOf } from "./refusals.ts";
import { SavePage, TakeOpenPage } from "./SavePage.tsx";
import { WishPage } from "./WishPage.tsx";

/** Almost nobody can use it, so nobody else has to load it. */
const SupportPage = lazy(() => import("./SupportPage.tsx"));

export function App() {
  return (
    <Look>
      <Header />
      <Boundary>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/account/deleted" element={<DeletedPage />} />
          <Route path="/account/no-room" element={<NoRoomPage />} />
          <Route element={<TakeOpenPage />}>
            <Route element={<SignedIn />}>
              <Route element={<WithAccount />}>
                <Route path="/save" element={<SavePage />} />
              </Route>
            </Route>
          </Route>
          <Route element={<SignedIn />}>
            <Route element={<WithAccount />}>
              <Route path="/lists" element={<Lists />} />
              <Route path="/lists/new" element={<StartList />} />
              <Route path="/lists/archive" element={<Archive />} />
              <Route path="/lists/:listId" element={<ListPage />} />
              <Route path="/lists/:listId/copy" element={<CopyListPage />} />
              <Route path="/lists/:listId/gifts" element={<GiftsPage />} />
              <Route path="/lists/:listId" element={<OnlyOpen />}>
                <Route path="edit" element={<ListSettings />} />
                <Route path="links/new" element={<LinkEditor />} />
                <Route path="links/:shareId" element={<LinkPage />} />
                <Route path="links/:shareId/edit" element={<LinkEditor />} />
                <Route path="order" element={<OrderPage />} />
                <Route path="paste/:batchId" element={<ReviewPage />} />
                <Route path="wishes/new" element={<WishPage />} />
                <Route path="wishes/:wishId" element={<WishPage />} />
                <Route path="wishes/:wishId/target" element={<TargetPage />} />
              </Route>
              <Route path="/account" element={<AccountPage />} />
              <Route path="/private" element={<PrivateIdeas />} />
              <Route path="/private/new" element={<PrivateIdeaPage />} />
              <Route path="/private/:ideaId" element={<PrivateIdeaPage />} />
              <Route path="/private/:ideaId/copy" element={<CopyPage />} />
            </Route>
            {/* Also works while everything else is switched off. */}
            <Route
              path="/support"
              element={
                <Suspense fallback={<Loading />}>
                  <SupportPage />
                </Suspense>
              }
            />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Boundary>
      <Footer />
    </Look>
  );
}

function Header() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { pathname } = useLocation();
  const ensure = useMutation(api.owner.account.ensure);
  const register = useMutation(api.owner.account.rememberBrowser);
  const signOut = useSignOut();
  useEffect(() => {
    if (isAuthenticated) {
      void recogniseBrowser(async (digest) => {
        await ensure();
        await register({ digest });
      });
    }
  }, [isAuthenticated, ensure, register]);
  return (
    <header className={`${column} flex items-center justify-between gap-4 pt-3`}>
      <Link
        to={isAuthenticated ? "/lists" : "/"}
        className="inline-flex min-h-11 items-center gap-2.5 text-xl font-extrabold"
      >
        <Parcel className="size-8" />
        {m.app_name()}
      </Link>
      {isAuthenticated ? (
        <Button
          look="plain"
          className="-mr-2"
          onClick={() => void forgetEverything().then(signOut)}
        >
          {m.sign_out()}
        </Button>
      ) : (
        !isLoading &&
        !pathname.startsWith("/sign-in") && (
          <Link to="/sign-in" className={buttonStyle("quiet", "-mr-2")}>
            {m.sign_in_title()}
          </Link>
        )
      )}
    </header>
  );
}

function Footer() {
  const { isAuthenticated } = useConvexAuth();
  return (
    <footer className={`${column} flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 pb-10 *:[a]:-mx-2`}>
      <LanguagePicker />
      {isAuthenticated && (
        <Link to="/account" className={buttonStyle("plain")}>
          {m.account_title()}
        </Link>
      )}
      <PrivacyLink />
    </footer>
  );
}

function SignIn() {
  const { isAuthenticated } = useConvexAuth();
  const { state } = useLocation() as { state: { next?: string } | null };
  // Remembered, because the steps of signing in are addresses of their own.
  const [next] = useState(state?.next ?? "/lists");
  if (isAuthenticated) return <Navigate to={next} replace />;
  return (
    <Screen title={m.sign_in_title()} intro={m.sign_in_body()}>
      <SignInForm next={next} />
      <Link to="/" className={buttonStyle("quiet", "mt-4 -ml-2")}>
        {m.back_to_start()}
      </Link>
    </Screen>
  );
}

function SignedIn() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { pathname } = useLocation();
  if (isLoading) return <Loading />;
  if (!isAuthenticated) return <Navigate to="/sign-in" state={{ next: pathname }} replace />;
  return <Outlet />;
}

/** Creates the account on someone's first visit, so that every screen inside can rely on it. */
function WithAccount() {
  const ensure = useMutation(api.owner.account.ensure);
  const [state, setState] = useState<"loading" | "ready" | { error: unknown }>("loading");
  useEffect(() => {
    ensure().then(
      () => setState("ready"),
      (error: unknown) => setState({ error }),
    );
  }, [ensure]);
  if (state === "loading") return <Loading />;
  if (state === "ready") return <Outlet />;
  switch (refusalOf(state.error)) {
    case "account_deleted":
      return <Navigate to="/account/deleted" replace />;
    case "full":
      return <Navigate to="/account/no-room" replace />;
    default:
      // For the boundary around all of this.
      throw state.error;
  }
}
