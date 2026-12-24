import type React from "react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ArrowRightIcon } from "lucide-react";
import { translate as t, useI18n } from "./i18n";
import { Deepo } from "./components/deepo/Deepo";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import { useSession } from "./components/Session";
import { Shell } from "./components/shell/Shell";
import {
  ACCOUNT_PATHS,
  AuthFrame,
  ConfirmPage,
  LoginPage,
  RequireAuth,
  ResetPasswordPage,
} from "./pages/Access";
// Pages that animate with framer-motion get it, with the reduced-motion
// setting, from their own chunks; the entry bundle stays free of it.
const motionPage = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: Promise<{ default: React.ComponentType<any> }>,
) =>
  Promise.all([page, import("./components/motion/MotionScope")]).then(
    ([loaded, scope]) => ({ default: scope.withMotionScope(loaded.default) }),
  );
const Home = lazy(() => motionPage(import("./pages/Home")));
const Landing = lazy(() => import("./pages/landing/Landing"));
const PublicAbout = lazy(() =>
  import("./pages/About").then((m) => ({ default: m.PublicAbout })),
);
/** Pages with a guest version outside the workspace. */
const PUBLIC_PAGES: Record<string, React.ComponentType> = {
  "/": Landing,
  "/about": PublicAbout,
};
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
const About = lazy(() => import("./pages/About"));
const Profile = lazy(() => import("./pages/Profile"));
const SIGNED_IN_HINT = "iz2.signed-in.v1";
/**
 * Guests get the introduction and About without the workspace around them. Until the session answers, the last known state decides,
 * so neither side sees the other one flash by.
 */
function Frame() {
  const { pathname, hash } = useLocation();
  const { session, user } = useSession();
  const [expected] = useState(() => {
    try {
      return localStorage.getItem(SIGNED_IN_HINT) === "true";
    } catch {
      return false;
    }
  });
  const signedIn = session ? user.role !== "anonymous" : expected;
  useEffect(() => {
    if (!session) return;
    try {
      localStorage.setItem(SIGNED_IN_HINT, String(signedIn));
    } catch {
      /* The hint only avoids a flash. */
    }
  }, [session, signedIn]);
  // Signed-in readers have the overview at "/", so the introduction gets an
  // address of its own; guests keep one address for it.
  const welcome = pathname === "/welcome";
  if (welcome && session && !signedIn)
    return <Navigate to={"/" + hash} replace />;
  const Public = welcome ? Landing : signedIn ? null : PUBLIC_PAGES[pathname];
  if (Public)
    return (
      <RouteErrorBoundary resetKey={pathname}>
        <Suspense fallback={null}>
          <Public />
        </Suspense>
      </RouteErrorBoundary>
    );
  if (!signedIn && ACCOUNT_PATHS.includes(pathname)) return <AuthFrame />;
  return <Shell />;
}
function NotFound() {
  useI18n();
  return (
    <div className="ui not-found">
      <span className="not-found-deepo">
        <Deepo act="shrug" />
      </span>
      <h1>{t("Page not found")}</h1>
      <p>{t("The address may be out of date. Return to the overview.")}</p>
      <Link className="ui-button" to="/">
        {t("Back to overview")} <ArrowRightIcon aria-hidden="true" />
      </Link>
    </div>
  );
}
export default function App() {
  useI18n();
  return (
    <Routes>
      <Route element={<Frame />}>
        <Route index element={<Home />} />
        {/* Frame shows the introduction here. */}
        <Route path="welcome" element={null} />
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
