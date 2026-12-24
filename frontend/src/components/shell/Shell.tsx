import {
  createContext,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import {
  ChevronRightIcon,
  MenuIcon,
  PanelLeftIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { cx } from "../../lib/utils";
import { LanguageMenu } from "../controls/LanguageMenu";
import { ThemeButton } from "../controls/ThemeButton";
import { RouteErrorBoundary } from "../RouteErrorBoundary";
import { LoginDialog, useSession } from "../Session";
import { PageState } from "../ui";
import WorkspaceFooter from "../WorkspaceFooter";
import { CommandSearch } from "./CommandSearch";
import { currentItem } from "./navigation";
import { Sidebar } from "./Sidebar";
import "../controls/controls.css";
import "./shell.css";

const FOLDED_KEY = "iz2.menu-folded.v1";
const SearchContext = createContext<() => void>(() => {});
/** Opens the company search from any page of the workspace. */
export const useCommandSearch = () => useContext(SearchContext);

function useFolded() {
  const [folded, setFolded] = useState(() => {
    try {
      return localStorage.getItem(FOLDED_KEY) === "true";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setFolded(!folded);
    try {
      localStorage.setItem(FOLDED_KEY, String(!folded));
    } catch {
      /* The menu still folds until the page is closed. */
    }
  };
  return [folded, toggle] as const;
}

/** The workspace around every signed-in page: menu, top bar and footer. */
export function Shell() {
  const { language } = useI18n();
  const { pathname, hash } = useLocation();
  const { user, loading } = useSession();
  const [folded, toggleFolded] = useFolded();
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [account, setAccount] = useState<"login" | "register" | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const openAccount = (next: "login" | "register") => {
    setMode(next);
    setAccount(next);
  };
  const item = currentItem(pathname);
  const name =
    item?.name ?? (pathname === "/profile" ? "Profile" : "Workspace");
  const inside = item && item.path !== "/" && pathname !== item.path;

  const firstRoute = useRef(true);
  useEffect(() => {
    setDrawer(false);
    const first = firstRoute.current;
    firstRoute.current = false;
    if (hash) {
      const frame = requestAnimationFrame(() => {
        document.getElementById(hash.slice(1))?.scrollIntoView();
      });
      return () => cancelAnimationFrame(frame);
    }
    // A fresh load already starts at the top (scroll restoration is manual,
    // see main.tsx), so only route changes scroll.
    if (first) return;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, hash]);
  useEffect(() => {
    document.title = t(name) + " · IZ2";
  }, [name, language]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      // The physical key: Ctrl K must also work on a Cyrillic layout.
      if (event.code !== "KeyK" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setSearching((now) => !now);
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <SearchContext.Provider value={() => setSearching(true)}>
      <div className={cx("app-shell shell", folded && "is-folded")}>
        <a href="#main-content" className="skip-link">
          {t("Skip to content")}
        </a>
        <aside className="shell-side">
          <Sidebar folded={folded} />
        </aside>
        <div className="shell-main">
          <header className="shell-bar">
            <Dialog.Root open={drawer} onOpenChange={setDrawer}>
              <Dialog.Trigger
                className="ui-icon-button shell-menu"
                aria-label={t("Open navigation")}
              >
                <MenuIcon aria-hidden="true" />
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="shell-veil" />
                <Dialog.Content
                  className="ui shell-drawer"
                  aria-describedby={undefined}
                >
                  <Dialog.Title className="sr-only">
                    {t("Workspace navigation")}
                  </Dialog.Title>
                  <Dialog.Close
                    className="ui-icon-button shell-drawer-close"
                    aria-label={t("Close navigation")}
                  >
                    <XIcon aria-hidden="true" />
                  </Dialog.Close>
                  <Sidebar onNavigate={() => setDrawer(false)} />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <button
              type="button"
              className="ui-icon-button shell-fold"
              aria-label={folded ? t("Unfold the menu") : t("Fold the menu")}
              aria-expanded={!folded}
              onClick={toggleFolded}
            >
              <PanelLeftIcon aria-hidden="true" />
            </button>
            <nav className="shell-path" aria-label={t("Breadcrumb")}>
              <ol>
                {inside ? (
                  <>
                    <li>
                      <Link to={item.path}>{t(name)}</Link>
                    </li>
                    <li aria-current="page">
                      <ChevronRightIcon aria-hidden="true" />
                      {t("Record")}
                    </li>
                  </>
                ) : (
                  <li aria-current="page">{t(name)}</li>
                )}
              </ol>
            </nav>
            <button
              type="button"
              className="shell-search"
              onClick={() => setSearching(true)}
              aria-label={t("Search companies")}
              aria-keyshortcuts="Control+K"
            >
              <SearchIcon aria-hidden="true" />
              <span>{t("Search company or BIN")}</span>
              <kbd>Ctrl K</kbd>
            </button>
            <ThemeButton />
            <LanguageMenu />
            {!loading && user.role === "anonymous" && (
              <div className="shell-account">
                <button
                  type="button"
                  className="ui-button is-quiet"
                  onClick={() => openAccount("login")}
                >
                  {t("Sign in")}
                </button>
                <button
                  type="button"
                  className="ui-button"
                  onClick={() => openAccount("register")}
                >
                  {t("Sign up")}
                </button>
              </div>
            )}
          </header>
          <main id="main-content" className="main-content" tabIndex={-1}>
            <RouteErrorBoundary resetKey={pathname}>
              <Suspense fallback={<PageState loading />}>
                <Outlet />
              </Suspense>
            </RouteErrorBoundary>
          </main>
          <WorkspaceFooter />
        </div>
        <CommandSearch open={searching} onOpenChange={setSearching} />
        <LoginDialog
          open={account !== null}
          onOpenChange={(open) => !open && setAccount(null)}
          initialMode={mode}
        />
      </div>
    </SearchContext.Provider>
  );
}
