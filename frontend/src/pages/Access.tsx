/**
 * Saved records need an account. The server enforces it (API permissions and a
 * redirect for data pages); these routes keep the interface in step: a guest
 * on a data page goes to sign in and comes back to the same address after.
 */
import { lazy, useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { ArrowRightIcon } from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import { useSession } from "../components/Session";
import { PageState } from "../components/ui";

const Profile = lazy(() => import("./Profile"));

/** A same-site path inside the workspace, or "/" for anything else. */
export function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("\\") || /[\u0000-\u001f]/.test(value)) return "/";
  // The server names the full address (/app/...); the router works below /app.
  if (value === "/app" || value === "/app/") return "/";
  return value.startsWith("/app/") ? value.slice("/app".length) : value;
}

export function loginPath(next: string): string {
  return "/login?next=" + encodeURIComponent(next);
}

/** Wraps data routes: guests are sent to sign in; `staff` routes also need staff. */
export function RequireAuth({ staff = false }: { staff?: boolean }) {
  useI18n();
  const { session, user } = useSession();
  const location = useLocation();
  if (!session) return <PageState loading />;
  if (user.role === "anonymous")
    return (
      <Navigate to={loginPath(location.pathname + location.search)} replace />
    );
  if (staff && user.role !== "staff")
    return (
      <div className="not-found">
        <span className="eyebrow">{t("403 / STAFF ONLY")}</span>
        <h1>{t("This list is for staff accounts.")}</h1>
        <p className="muted">
          {t(
            "It shows shared phone numbers and emails, so only staff can open it.",
          )}
        </p>
        <Link className="button button-primary" to="/clusters">
          {t("Back to relationship groups")} <ArrowRightIcon />
        </Link>
      </div>
    );
  return <Outlet />;
}

/** Sign-in page; returns to `next` once signed in. */
export function LoginPage() {
  const { session, user } = useSession();
  const [params] = useSearchParams();
  if (!session) return <PageState loading />;
  if (user.role !== "anonymous")
    return <Navigate to={safeNext(params.get("next"))} replace />;
  return <Profile />;
}

/** Opens the emailed confirmation link: activates the account and signs in. */
export function ConfirmPage() {
  useI18n();
  const { confirm } = useSession();
  const [params] = useSearchParams();
  const uid = params.get("uid") ?? "";
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"working" | "done" | "failed">(
    uid && token ? "working" : "failed",
  );
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !uid || !token) return;
    started.current = true;
    confirm(uid, token).then(
      () => setState("done"),
      () => setState("failed"),
    );
  }, [confirm, uid, token]);
  if (state === "working") return <PageState loading />;
  return (
    <div className="not-found">
      <span className="eyebrow">{t("ACCOUNT")}</span>
      <h1>
        {state === "done"
          ? t("Your account is confirmed.")
          : t("This confirmation link is invalid or has expired.")}
      </h1>
      <p className="muted">
        {state === "done"
          ? t("You are signed in and can open saved records.")
          : t(
              "Register again to get a new link, or sign in if you already confirmed.",
            )}
      </p>
      <Link
        className="button button-primary"
        to={state === "done" ? "/" : "/login"}
      >
        {state === "done" ? t("Back to overview") : t("Sign in")}{" "}
        <ArrowRightIcon />
      </Link>
    </div>
  );
}
