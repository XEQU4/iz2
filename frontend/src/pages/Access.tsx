/**
 * Saved records need an account. The server enforces it (API permissions and a
 * redirect for data pages); these routes keep the interface in step: a guest
 * on a data page goes to sign in and comes back to the same address after.
 */
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import { ArrowRightIcon } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { LanguageMenu } from "../components/controls/LanguageMenu";
import { ThemeButton } from "../components/controls/ThemeButton";
import { Deepo, type DeepoAct } from "../components/deepo/Deepo";
import "../components/AccountDialog.css";
import { translate as t, useI18n } from "../i18n";
import { AccountForm, useSession } from "../components/Session";
import { PageState } from "../components/ui";
import {
  PasswordField,
  PasswordStrength,
} from "../components/forms/PasswordField";
import { accountErrors, translateAccountMessage } from "../lib/accountForms";
import { ApiError } from "../lib/api";

/** A same-site path inside the workspace, or "/" for anything else. */
export function safeNext(value: string | null): string {
  if (!value) return "/";
  // The server names the full address (/app/...); the router works below /app.
  const path = value.replace(/^\/app(?=\/|$)/, "") || "/";
  // Checked after the cut: "/app//site" must not become another site.
  if (!path.startsWith("/") || path.startsWith("//")) return "/";
  return /[\\\u0000-\u001f]/.test(path) ? "/" : path;
}

/** Server pages outside the React router that need an account (API docs). */
const SERVER_PAGES = ["/api/v1/docs/", "/api/v1/schema/"];

/** The server page to load after sign-in, or null for workspace routes. */
export function serverNext(value: string | null): string | null {
  return value && SERVER_PAGES.includes(value) ? value : null;
}

export function loginPath(next: string): string {
  return "/login?next=" + encodeURIComponent(next);
}

/** Account pages of a guest stand alone, without the workspace menu. */
export const ACCOUNT_PATHS = ["/login", "/confirm", "/reset-password"];
export function AuthFrame() {
  useI18n();
  return (
    <div className="ui auth-frame">
      <header>
        <Link to="/" aria-label={t("IZ2 overview")}>
          <BrandMark />
        </Link>
        <div>
          <ThemeButton />
          <LanguageMenu />
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

/** Deepo, a heading, one sentence and whatever the visitor does next. */
function AuthPage({
  title,
  hint,
  act,
  children,
}: {
  title: string;
  hint?: string;
  act?: DeepoAct;
  children?: ReactNode;
}) {
  return (
    <div className="ui auth">
      <span className="auth-deepo">
        <Deepo act={act} />
      </span>
      <h1>{title}</h1>
      {hint && <p>{hint}</p>}
      {children}
    </div>
  );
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
      <AuthPage
        title={t("This list is for staff accounts.")}
        hint={t(
          "It shows shared phone numbers and emails, so only staff can open it.",
        )}
        act="shrug"
      >
        <Link className="ui-button" to="/clusters">
          {t("Back to relationship groups")} <ArrowRightIcon />
        </Link>
      </AuthPage>
    );
  return <Outlet />;
}

/** Sign-in page; returns to `next` once signed in. */
export function LoginPage() {
  const { session, user } = useSession();
  const [params] = useSearchParams();
  const server = serverNext(params.get("next"));
  const [registering, setRegistering] = useState(false);
  const signedIn = Boolean(session) && user.role !== "anonymous";
  useEffect(() => {
    // The API docs are a server page: load it in full instead of routing.
    if (signedIn && server) window.location.replace(server);
  }, [signedIn, server]);
  if (!session) return <PageState loading />;
  if (signedIn)
    return server ? (
      <PageState loading />
    ) : (
      <Navigate to={safeNext(params.get("next"))} replace />
    );
  return (
    <AuthPage
      title={t(registering ? "Create an account" : "Sign in to your workspace")}
    >
      <div className="auth-card">
        <AccountForm
          idPrefix="login-page"
          onMode={(mode) => setRegistering(mode === "register")}
        />
      </div>
    </AuthPage>
  );
}

/** Opens the emailed confirmation link: marks the address confirmed. */
type ConfirmState = "working" | "done" | "already" | "expired" | "failed";

export function ConfirmPage() {
  useI18n();
  const { confirm, user, resendConfirmation, resendFromLink } = useSession();
  const [params] = useSearchParams();
  const uid = params.get("uid") ?? "";
  const token = params.get("token") ?? "";
  const [state, setState] = useState<ConfirmState>(
    uid && token ? "working" : "failed",
  );
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !uid || !token) return;
    started.current = true;
    confirm(uid, token).then(
      () => setState("done"),
      (error: unknown) => {
        const code = error instanceof ApiError ? error.code : "";
        setState(
          code === "already_confirmed"
            ? "already"
            : code === "confirmation_expired"
              ? "expired"
              : "failed",
        );
      },
    );
  }, [confirm, uid, token]);
  if (state === "working") return <PageState loading />;
  const signedIn = user.role !== "anonymous";
  // A signed-in account whose address is confirmed has nothing left to do here.
  const already =
    state === "already" ||
    (state !== "done" && signedIn && user.email_confirmed === true);
  // Signed in: the account's own resend. Signed out: a new link from this one.
  const canResend =
    !already &&
    state !== "done" &&
    (signedIn ? user.email_confirmed === false : Boolean(uid && token));

  async function resend() {
    if (sending) return;
    setSending(true);
    try {
      setNotice(
        translateAccountMessage(
          signedIn
            ? await resendConfirmation()
            : await resendFromLink(uid, token),
        ),
      );
    } catch {
      setNotice(t("Could not send. Try again."));
    } finally {
      setSending(false);
    }
  }

  const title =
    state === "done"
      ? t("Your email is confirmed.")
      : already
        ? t("Your email is already confirmed.")
        : state === "expired"
          ? t("This confirmation link has expired.")
          : t("This confirmation link is invalid or has expired.");
  const hint =
    state === "done" || already
      ? signedIn
        ? t("You can open saved records.")
        : t("Sign in to open saved records.")
      : canResend
        ? t("We can send a new link to the address of the account.")
        : t("Sign in to ask for a new link on your profile page.");
  return (
    <AuthPage
      title={title}
      hint={hint}
      act={state === "done" || already ? "found" : "shrug"}
    >
      {notice ? (
        <p className="form-notice" role="status">
          {notice}
        </p>
      ) : null}
      {canResend && !notice ? (
        <button
          type="button"
          className="ui-button"
          onClick={resend}
          disabled={sending}
        >
          {sending ? t("Sending…") : t("Send the link again")}
        </button>
      ) : null}
      {state === "done" || already ? (
        <Link
          className="ui-button"
          to={already ? "/profile" : signedIn ? "/" : "/login"}
        >
          {already
            ? t("Open profile")
            : signedIn
              ? t("Back to overview")
              : t("Sign in")}{" "}
          <ArrowRightIcon />
        </Link>
      ) : !canResend ? (
        <Link className="ui-button" to="/login">
          {t("Sign in")} <ArrowRightIcon />
        </Link>
      ) : null}
    </AuthPage>
  );
}

/**
 * "Forgot password": without a link it asks for the email (same answer for any
 * address); with the emailed uid and token it sets a new password and signs in.
 */
export function ResetPasswordPage() {
  useI18n();
  const { requestPasswordReset, resetPassword } = useSession();
  const [params] = useSearchParams();
  const uid = params.get("uid") ?? "";
  const token = params.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const withLink = Boolean(uid && token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setFieldError(null);
    try {
      if (withLink) {
        await resetPassword(uid, token, password);
        setDone(true);
      } else {
        setNotice(await requestPasswordReset(email.trim()));
      }
    } catch (value) {
      const result = accountErrors(value, "Could not finish. Try again.");
      setError(result.message);
      setFieldError(result.fields.password ?? result.fields.email ?? null);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  if (done)
    return (
      <AuthPage
        title={t("Your password is changed.")}
        hint={t("You are signed in here; other devices were signed out.")}
        act="found"
      >
        <Link className="ui-button" to="/">
          {t("Back to overview")} <ArrowRightIcon />
        </Link>
      </AuthPage>
    );
  return (
    <AuthPage
      title={withLink ? t("Choose a new password") : t("Reset your password")}
      hint={
        withLink
          ? t("The link works once and expires one hour after it was sent.")
          : t(
              "Enter the email of your account. We will send a link to choose a new password.",
            )
      }
    >
      <form
        className="auth-card account-form"
        onSubmit={(event) => void submit(event)}
        noValidate={false}
      >
        {withLink ? (
          <PasswordField
            id="reset-password"
            label={t("New password")}
            name="password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
            disabled={busy}
            invalid={Boolean(fieldError)}
            describedBy="reset-password-strength"
            placeholder={t("At least 8 characters")}
          >
            {fieldError ? (
              <span className="account-field-error">
                {translateAccountMessage(fieldError)}
              </span>
            ) : (
              <PasswordStrength
                id="reset-password-strength"
                password={password}
                context={[]}
              />
            )}
          </PasswordField>
        ) : (
          <div className="account-field">
            <label htmlFor="reset-email">{t("Email")}</label>
            <input
              id="reset-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={busy || Boolean(notice)}
              placeholder={t("you@example.com")}
            />
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {translateAccountMessage(error)}
          </p>
        )}
        {notice && (
          <p className="form-notice" role="status">
            {translateAccountMessage(notice)}
          </p>
        )}
        {!notice && (
          <button className="ui-button" type="submit" disabled={busy}>
            {busy
              ? t("Connecting…")
              : withLink
                ? t("Save new password")
                : t("Send the link")}
            <ArrowRightIcon aria-hidden="true" />
          </button>
        )}
      </form>
      <Link to="/login">{t("Back to sign in")}</Link>
    </AuthPage>
  );
}
