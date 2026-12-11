import type React from "react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  Building2Icon,
  ChevronRightIcon,
  FileSignatureIcon,
  FileTextIcon,
  InfoIcon,
  LayoutDashboardIcon,
  LockIcon,
  LogInIcon,
  MenuIcon,
  NetworkIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
  XIcon,
  ZapIcon,
} from "lucide-react";
import { translate as t, useI18n, LanguageSwitch } from "./i18n";
import { BrandLink } from "./components/BrandMark";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Link,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { LoginDialog, useSession } from "./components/Session";
import {
  ConfirmPage,
  LoginPage,
  RequireAuth,
  ResetPasswordPage,
} from "./pages/Access";
import { useMotionPreferences } from "./components/MotionPreferences";
import { PageState } from "./components/ui";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import { isKeyboardFocus } from "./lib/utils";
import { deviceCanAnimate, isPhoneViewport } from "./lib/device";
import WorkspaceFooter from "./components/WorkspaceFooter";
import { APP_VERSION } from "./version";
import "./styles/topbar.css";
// Pages that animate with framer-motion get it, with the reduced-motion
// setting, from their own chunks; the entry bundle stays free of it.
const motionPage = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: Promise<{ default: React.ComponentType<any> }>,
) =>
  Promise.all([page, import("./components/motion/MotionScope")]).then(
    ([loaded, scope]) => ({ default: scope.withMotionScope(loaded.default) }),
  );
// Overview and the sky load as their own chunks, off the entry bundle.
const Home = lazy(() => motionPage(import("./pages/Home")));
const Particles = lazy(() => import("./components/effects/Particles"));
const Companies = lazy(() =>
  motionPage(
    import("./pages/Companies").then((m) => ({ default: m.Companies })),
  ),
);
const CompanyDetail = lazy(() =>
  import("./pages/CompanyDetail").then((m) => ({ default: m.CompanyDetail })),
);
const People = lazy(() =>
  motionPage(import("./pages/People").then((m) => ({ default: m.People }))),
);
const PersonDetail = lazy(() =>
  import("./pages/PersonDetail").then((m) => ({ default: m.PersonDetail })),
);
const Contracts = lazy(() =>
  motionPage(
    import("./pages/Contracts").then((m) => ({ default: m.Contracts })),
  ),
);
const Clusters = lazy(() =>
  motionPage(import("./pages/Clusters").then((m) => ({ default: m.Clusters }))),
);
const ReviewCandidates = lazy(() =>
  motionPage(
    import("./pages/ReviewCandidates").then((m) => ({
      default: m.ReviewCandidates,
    })),
  ),
);
const ClusterDetail = lazy(() =>
  import("./pages/ClusterDetail").then((m) => ({ default: m.ClusterDetail })),
);
const About = lazy(() => motionPage(import("./pages/About")));
const Profile = lazy(() => import("./pages/Profile"));
const navigation = [
  { path: "/", name: "Overview", icon: LayoutDashboardIcon },
  { path: "/clusters", name: "Relationship groups", icon: NetworkIcon },
  { path: "/companies", name: "Companies", icon: Building2Icon },
  { path: "/people", name: "People", icon: UsersIcon },
  { path: "/contracts", name: "Contracts", icon: FileSignatureIcon },
  { path: "/about", name: "About Us", icon: InfoIcon },
];
function Brand({ compact = false }: { compact?: boolean }) {
  useI18n();
  return <BrandLink compact={compact} caption={t("INTELLIGENCE")} />;
}
type NavMotionModule = typeof import("./components/motion/NavMotion");
/**
 * The animated nav highlight and focus frame use framer-motion. They load after
 * the page is idle and only with motion on; until then the same surfaces are
 * drawn without animation, so the sidebar looks identical at rest.
 */
function useNavMotion(shown: boolean) {
  const { enabled } = useMotionPreferences();
  const [module, setModule] = useState<NavMotionModule | null>(null);
  useEffect(() => {
    if (!enabled || !shown || module) return;
    let cancelled = false;
    const load = () =>
      void import("./components/motion/NavMotion").then((loaded) => {
        if (!cancelled) setModule(loaded);
      });
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(load, { timeout: 3000 })
      : window.setTimeout(load, 1500);
    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [enabled, shown, module]);
  return enabled ? module : null;
}
/**
 * Whether the fixed sidebar is on screen (the CSS hides it at 820 px and
 * below). A hidden sidebar keeps its static highlight: mounting the animated
 * one measures the page, a full layout a phone cannot spare while loading.
 */
function useSidebarShown() {
  const [shown, setShown] = useState(
    () =>
      typeof window.matchMedia !== "function" ||
      window.matchMedia(SIDEBAR_QUERY).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(SIDEBAR_QUERY);
    const update = () => setShown(query.matches);
    query.addEventListener?.("change", update);
    return () => query.removeEventListener?.("change", update);
  }, []);
  return shown;
}
const SIDEBAR_QUERY = "(min-width: 821px)";
function StaticFocusFrame() {
  return (
    <span className="nav-focus-frame" aria-hidden="true">
      <i className="focus-corner top-left" />
      <i className="focus-corner top-right" />
      <i className="focus-corner bottom-left" />
      <i className="focus-corner bottom-right" />
    </span>
  );
}
function SideNav({ close }: { close?: () => void }) {
  useI18n();
  const sidebarShown = useSidebarShown();
  // The phone drawer mounts only while it is open, so it is always shown.
  const navMotion = useNavMotion(Boolean(close) || sidebarShown);
  const [hoverPath, setHoverPath] = useState<string | null>(null);
  const [focusedPath, setFocusedPath] = useState<string | null>(null);
  const focusPath = hoverPath ?? focusedPath;
  const scope = close ? "mobile-navigation" : "navigation";
  return (
    <>
      <div className="sidebar-brand">
        <Brand />
      </div>
      <div className="nav-label">{t("WORKSPACE")}</div>
      <nav className="primary-nav" aria-label={t("Main navigation")}>
        {navigation.map(({ path, name, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === "/"}
            onClick={close}
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") setHoverPath(path);
            }}
            onPointerLeave={() => setHoverPath(null)}
            onFocus={(event) => {
              // Keyboard focus only: a mouse click leaves no focus frame.
              if (isKeyboardFocus(event.currentTarget)) setFocusedPath(path);
            }}
            onBlur={() => setFocusedPath(null)}
            className={({ isActive }) =>
              isActive ? "nav-link active" : "nav-link"
            }
          >
            {({ isActive }) => (
              <>
                {isActive &&
                  (navMotion ? (
                    <navMotion.ActiveSurface
                      layoutId={
                        close ? "mobile-navigation-active" : "navigation-active"
                      }
                    />
                  ) : (
                    <span className="nav-active-surface" aria-hidden="true" />
                  ))}
                {/* Hover or keyboard focus only; the active page has its own
                    surface, so a mouse click leaves no frame behind. */}
                {focusPath === path &&
                  (navMotion ? (
                    <navMotion.FocusFrame scope={scope} />
                  ) : (
                    <StaticFocusFrame />
                  ))}
                <Icon aria-hidden="true" />
                <span className="nav-name">{t(name)}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {close && <DrawerSettings />}
      <div className="sidebar-bottom">
        <div className="sidebar-note">
          <span className="note-symbol">
            <LockIcon aria-hidden="true" />
          </span>
          <p>
            {t("Evidence first.")}
            <br />
            <span>{t("Every connection has a source.")}</span>
          </p>
        </div>
        <a
          href="/api/v1/docs/"
          target="_blank"
          rel="noreferrer"
          className="sidebar-external"
        >
          <FileTextIcon aria-hidden="true" /> {t("API documentation")}{" "}
          <ArrowUpRightIcon aria-hidden="true" />
        </a>
        <div className="sidebar-version">
          <span>{t("IZ2 WORKSPACE")}</span>
          <span>V{APP_VERSION}</span>
        </div>
      </div>
    </>
  );
}
/**
 * Language and animation controls inside the phone menu: the narrow header
 * keeps only the logo, search and account.
 */
function DrawerSettings() {
  useI18n();
  const { enabled, toggle, reduced } = useMotionPreferences();
  return (
    <div className="drawer-settings" role="group" aria-label={t("Settings")}>
      <div className="nav-label">{t("SETTINGS")}</div>
      <div className="drawer-setting">
        <span>{t("Language")}</span>
        <LanguageSwitch />
      </div>
      <div className="drawer-setting">
        <span id="drawer-motion-label">{t("Animations")}</span>
        <button
          type="button"
          className={"drawer-toggle" + (enabled ? " is-on" : "")}
          role="switch"
          aria-checked={enabled}
          aria-labelledby="drawer-motion-label"
          onClick={toggle}
          disabled={reduced}
          title={
            reduced
              ? t("Reduced motion follows your device settings")
              : undefined
          }
        >
          <ZapIcon aria-hidden="true" />
          <span>{enabled ? t("On") : t("Off")}</span>
        </button>
      </div>
    </div>
  );
}
/**
 * The sky (stars, moon, constellations) mounts once the page is idle, so it
 * never delays the first paint. Phones and weak devices draw the same star
 * field with the DOM layer instead of WebGL (no context or shader compile);
 * weak devices and data saving also hold the sky still.
 */
function DeferredSky() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => setReady(true), { timeout: 1500 })
      : window.setTimeout(() => setReady(true), 600);
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <Particles enabled={deviceCanAnimate()} webgl={useWebglSky()} />
    </Suspense>
  );
}
function useWebglSky() {
  return !isPhoneViewport() && deviceCanAnimate();
}
function Layout() {
  const { language } = useI18n();
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const [mobile, setMobile] = useState(false);
  const [login, setLogin] = useState(false);
  const [accountMode, setAccountMode] = useState<"login" | "register">("login");
  const { session, user, loading } = useSession();
  const { enabled, toggle, reduced } = useMotionPreferences();
  const firstRoute = useRef(true);
  useEffect(() => {
    setMobile(false);
    setSearchOpen(false);
    const first = firstRoute.current;
    firstRoute.current = false;
    if (hash) {
      const frame = requestAnimationFrame(() => {
        document.getElementById(hash.slice(1))?.scrollIntoView();
      });
      return () => cancelAnimationFrame(frame);
    }
    // A fresh load already starts at the top (scroll restoration is manual,
    // see main.tsx), so only route changes scroll; scrolling on the first
    // mount would force a full layout while the page is still loading.
    if (first) return;
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, hash]);
  useEffect(() => {
    const title =
      navigation.find((item) =>
        item.path === "/" ? pathname === "/" : pathname.startsWith(item.path),
      )?.name ?? (pathname === "/profile" ? "Profile" : "Workspace");
    document.title = t(title) + " · IZ2";
  }, [pathname, language]);
  const current = navigation.find((item) =>
    item.path === "/" ? pathname === "/" : pathname.startsWith(item.path),
  );
  const CurrentIcon =
    current?.icon ?? (pathname === "/profile" ? UserIcon : LayoutDashboardIcon);
  function submit(event: FormEvent) {
    event.preventDefault();
    navigate(
      "/companies" +
        (search.trim() ? "?search=" + encodeURIComponent(search.trim()) : ""),
    );
    setSearch("");
    setSearchOpen(false);
  }
  // On phones the search field opens from its icon and takes the header row.
  function openSearch() {
    setSearchOpen(true);
    requestAnimationFrame(() => searchInput.current?.focus());
  }
  function closeSearch() {
    setSearchOpen(false);
    requestAnimationFrame(() => searchToggle.current?.focus());
  }
  return (
    <div className="app-shell">
      <DeferredSky />
      <a href="#main-content" className="skip-link">
        {t("Skip to content")}
      </a>
      <aside className="sidebar">
        <SideNav />
      </aside>
      <div className="workspace">
        <header className={"topbar" + (searchOpen ? " search-open" : "")}>
          <div className="mobile-brand">
            <Brand compact />
          </div>
          <Dialog.Root open={mobile} onOpenChange={setMobile}>
            <Dialog.Trigger
              className="icon-button mobile-menu"
              aria-label={t("Open navigation")}
            >
              <MenuIcon />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="nav-overlay" />
              <Dialog.Content className="mobile-drawer">
                <Dialog.Title className="sr-only">
                  {t("Workspace navigation")}
                </Dialog.Title>
                <Dialog.Description className="sr-only">
                  {t("Explore companies, relationships, people and contracts.")}
                </Dialog.Description>
                <Dialog.Close
                  className="drawer-close icon-button"
                  aria-label={t("Close navigation")}
                >
                  <XIcon />
                </Dialog.Close>
                <SideNav close={() => setMobile(false)} />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <nav className="topbar-location" aria-label={t("Breadcrumb")}>
            <ol>
              <li className="topbar-crumb">{t("Workspace")}</li>
              <li className="topbar-crumb-separator" aria-hidden="true">
                <ChevronRightIcon />
              </li>
              <li
                className="topbar-crumb topbar-crumb-current"
                aria-current="page"
              >
                <CurrentIcon aria-hidden="true" />
                <strong>
                  {t(
                    current?.name ??
                      (pathname === "/profile" ? "Profile" : "Overview"),
                  )}
                </strong>
              </li>
            </ol>
          </nav>
          <form
            id="global-search"
            className="global-search"
            role="search"
            onSubmit={submit}
            onKeyDown={(event) => {
              if (event.key === "Escape" && searchOpen) {
                event.preventDefault();
                closeSearch();
              }
            }}
          >
            <SearchIcon aria-hidden="true" />
            <input
              ref={searchInput}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={100}
              placeholder={t("Search company or BIN")}
              aria-label={t("Search companies")}
            />
            <button
              type="button"
              className="icon-button search-close"
              onClick={closeSearch}
              aria-label={t("Close search")}
            >
              <XIcon aria-hidden="true" />
            </button>
          </form>
          <div className="topbar-actions">
            <button
              ref={searchToggle}
              type="button"
              className="icon-button search-toggle"
              onClick={openSearch}
              aria-label={t("Search companies")}
              aria-expanded={searchOpen}
              aria-controls="global-search"
            >
              <SearchIcon aria-hidden="true" />
            </button>
            <LanguageSwitch />
            <span
              className={"connection-status " + (session ? "connected" : "")}
            >
              <i />
              {t(
                session
                  ? "API connected"
                  : loading
                    ? "Connecting"
                    : "API unavailable",
              )}
            </span>
            <button
              type="button"
              className={
                "icon-button motion-toggle " + (enabled ? "is-on" : "")
              }
              onClick={toggle}
              aria-label={t(
                enabled
                  ? "Pause decorative animations"
                  : "Enable decorative animations",
              )}
              aria-pressed={enabled}
              disabled={reduced}
              title={t(
                reduced
                  ? "Reduced motion follows your device settings"
                  : enabled
                    ? "Pause animations"
                    : "Enable animations",
              )}
            >
              <ZapIcon aria-hidden="true" />
            </button>
            {user.role === "anonymous" ? (
              <>
                <button
                  className="button account-button"
                  disabled={loading}
                  onClick={() => {
                    setAccountMode("login");
                    setLogin(true);
                  }}
                >
                  <LogInIcon aria-hidden="true" />
                  <span>{t("Sign in")}</span>
                </button>
                <button
                  className="button button-primary account-signup"
                  disabled={loading}
                  onClick={() => {
                    setAccountMode("register");
                    setLogin(true);
                  }}
                >
                  {t("Sign up")}
                </button>
              </>
            ) : (
              <Link
                className="button account-button account-profile-link"
                to="/profile"
                aria-label={t("Open profile for {username}", {
                  username: user.username ?? "",
                })}
              >
                <UserIcon aria-hidden="true" />
                <span>{user.username}</span>
              </Link>
            )}
          </div>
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
      <LoginDialog
        open={login}
        onOpenChange={setLogin}
        initialMode={accountMode}
      />
    </div>
  );
}
function NotFound() {
  useI18n();
  return (
    <div className="not-found">
      <span className="eyebrow">{t("404 / UNCHARTED TERRITORY")}</span>
      <h1>{t("This page is outside the network.")}</h1>
      <p className="muted">
        {t("Return to the workspace to continue exploring saved evidence.")}
      </p>
      <Link className="button button-primary" to="/">
        {t("Back to overview")} <ArrowRightIcon />
      </Link>
    </div>
  );
}
export default function App() {
  useI18n();
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="about" element={<About />} />
        <Route path="profile" element={<Profile />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="confirm" element={<ConfirmPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        {/* Saved records: signed-in accounts only (the server enforces it too). */}
        <Route element={<RequireAuth />}>
          <Route path="companies" element={<Companies />} />
          <Route path="companies/:id" element={<CompanyDetail />} />
          <Route path="people" element={<People />} />
          <Route path="people/:id" element={<PersonDetail />} />
          <Route path="contracts" element={<Contracts />} />
          <Route path="clusters" element={<Clusters />} />
          <Route path="clusters/:uuid" element={<ClusterDetail />} />
        </Route>
        <Route element={<RequireAuth staff />}>
          <Route path="clusters/candidates" element={<ReviewCandidates />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
