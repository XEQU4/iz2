import {
  ArrowRightIcon,
  CheckIcon,
  KeyRoundIcon,
  NetworkIcon,
  UserIcon,
  XIcon,
} from "lucide-react";
import { chosenLanguage, translate as t, useI18n } from "../i18n";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ApiError, apiFetch, getJson, setCsrfRecovery } from "../lib/api";
import type {
  AccountRegistration,
  Capabilities,
  Session,
  SessionUser,
} from "../lib/types";
import {
  accountErrors,
  translateAccountMessage,
  type FieldErrors,
} from "../lib/accountForms";
import { PasswordField, PasswordStrength } from "./forms/PasswordField";
import "./AccountDialog.css";
import { useDecorationActive } from "./motion/useDecorationActive";

const anonymousUser: SessionUser = {
  id: null,
  username: null,
  role: "anonymous",
};
const anonymousCapabilities: Capabilities = {
  can_save_views: false,
  can_start_jobs: false,
};

interface SessionContextValue {
  session: Session | null;
  user: SessionUser;
  capabilities: Capabilities;
  csrfToken: string | null;
  loading: boolean;
  error: ApiError | null;
  refresh: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  /** Creates the account and signs it in. */
  register: (details: AccountRegistration) => Promise<void>;
  /** Confirms the email of the account named by the emailed link. */
  confirm: (uid: string, token: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  resetPassword: (
    uid: string,
    token: string,
    password: string,
  ) => Promise<void>;
  resendConfirmation: () => Promise<string>;
  /** Signed out: asks for a new link from an old one; the same answer whatever it holds. */
  resendFromLink: (uid: string, token: string) => Promise<string>;
  changePassword: (details: {
    current_password: string;
    new_password: string;
    new_password_confirm: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const CONFIRM_OUTCOMES = new Set([
  "already_confirmed",
  "confirmation_expired",
  "confirmation_invalid",
]);

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  useI18n();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const sequence = useRef(0);
  const mounted = useRef(true);
  const bootstrapAbort = useRef<AbortController | null>(null);

  const commit = useCallback((value: Session, request: number) => {
    if (mounted.current && request === sequence.current) {
      sessionRef.current = value;
      setSession(value);
      setError(null);
    }
  }, []);

  const failure = useCallback((value: unknown, request: number) => {
    if (mounted.current && request === sequence.current) {
      setError(
        value instanceof ApiError
          ? value
          : new ApiError("Session could not be updated."),
      );
    }
  }, []);

  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    bootstrapAbort.current?.abort();
    const abort = new AbortController();
    bootstrapAbort.current = abort;
    setLoading(true);
    try {
      commit(await getJson<Session>("session/", abort.signal), request);
    } catch (value) {
      failure(value, request);
      throw value;
    } finally {
      if (bootstrapAbort.current === abort) bootstrapAbort.current = null;
      if (mounted.current && request === sequence.current) setLoading(false);
    }
  }, [commit, failure]);

  // A write rejected for a stale CSRF token asks here for a fresh one (once).
  // The fresh session is shown at once, so a sign-in or sign-out made in another
  // tab is visible; an ordinary write is retried only for the same account.
  useEffect(
    () =>
      setCsrfRecovery(async (scope) => {
        const before = sessionRef.current?.user.id ?? null;
        const fresh = await getJson<Session>("session/");
        if (mounted.current) {
          sessionRef.current = fresh;
          setSession(fresh);
        }
        if (scope === "same-user" && (fresh.user.id ?? null) !== before)
          return null;
        return fresh.csrf_token;
      }),
    [],
  );

  useEffect(() => {
    mounted.current = true;
    void refresh().catch(() => undefined);
    return () => {
      mounted.current = false;
      sequence.current++;
      bootstrapAbort.current?.abort();
    };
  }, [refresh]);

  const login = useCallback(
    async (username: string, password: string) => {
      const request = ++sequence.current;
      // A discarded bootstrap also sets a cookie: abort it before rotating login CSRF.
      bootstrapAbort.current?.abort();
      bootstrapAbort.current = null;
      setLoading(true);
      setError(null);
      try {
        // An anonymous login also requires CSRF; bootstrap without retaining credentials.
        const current =
          sessionRef.current ?? (await getJson<Session>("session/"));
        const result = await apiFetch<Session>("session/login/", {
          method: "POST",
          body: { username, password },
          csrfToken: current.csrf_token,
          csrfRetry: "any",
        });
        commit(result, request);
      } catch (value) {
        failure(value, request);
        throw value;
      } finally {
        if (mounted.current && request === sequence.current) setLoading(false);
      }
    },
    [commit, failure],
  );

  const logout = useCallback(async () => {
    const request = ++sequence.current;
    bootstrapAbort.current?.abort();
    bootstrapAbort.current = null;
    setLoading(true);
    setError(null);
    try {
      const current = sessionRef.current;
      if (!current || current.user.role === "anonymous") return;
      try {
        await apiFetch<void>("session/logout/", {
          method: "POST",
          csrfToken: current.csrf_token,
          csrfRetry: "any",
        });
      } catch (value) {
        // Signed out in another tab already: the goal is reached.
        if (!(value instanceof ApiError && value.code === "not_authenticated"))
          throw value;
      }
      // Logout rotates CSRF. Clear local authority before retrieving the new anonymous token.
      if (mounted.current && request === sequence.current) {
        sessionRef.current = null;
        setSession(null);
      }
      commit(await getJson<Session>("session/"), request);
    } catch (value) {
      failure(value, request);
      throw value;
    } finally {
      if (mounted.current && request === sequence.current) setLoading(false);
    }
  }, [commit, failure]);

  const register = useCallback(
    async (details: AccountRegistration) => {
      const request = ++sequence.current;
      bootstrapAbort.current?.abort();
      bootstrapAbort.current = null;
      setLoading(true);
      setError(null);
      try {
        const current =
          sessionRef.current ?? (await getJson<Session>("session/"));
        const result = await apiFetch<Session>("session/register/", {
          method: "POST",
          body: { language: chosenLanguage(), ...details },
          csrfToken: current.csrf_token,
          csrfRetry: "any",
        });
        // Signed in at once; the emailed link only confirms the address.
        commit(result, request);
      } catch (value) {
        failure(value, request);
        throw value;
      } finally {
        if (mounted.current && request === sequence.current) setLoading(false);
      }
    },
    [commit, failure],
  );

  /** Asks for a reset link; resolves to the server's message (the same for any address). */
  const requestPasswordReset = useCallback(async (email: string) => {
    const current = sessionRef.current ?? (await getJson<Session>("session/"));
    const result = await apiFetch<{ detail: string }>(
      "session/password-reset/",
      {
        method: "POST",
        body: { email, language: chosenLanguage() },
        csrfToken: current.csrf_token,
        csrfRetry: "any",
      },
    );
    return result.detail;
  }, []);

  /** Sets a new password from the emailed link and signs in. */
  const resetPassword = useCallback(
    async (uid: string, token: string, password: string) => {
      const request = ++sequence.current;
      setLoading(true);
      setError(null);
      try {
        const current =
          sessionRef.current ?? (await getJson<Session>("session/"));
        const result = await apiFetch<Session>(
          "session/password-reset/confirm/",
          {
            method: "POST",
            body: { uid, token, password },
            csrfToken: current.csrf_token,
            csrfRetry: "any",
          },
        );
        commit(result, request);
      } catch (value) {
        failure(value, request);
        throw value;
      } finally {
        if (mounted.current && request === sequence.current) setLoading(false);
      }
    },
    [commit, failure],
  );

  /** Emails the confirmation link again to the signed-in account. */
  const resendConfirmation = useCallback(async () => {
    const result = await apiFetch<{ detail: string }>(
      "account/email/confirm/",
      {
        method: "POST",
        body: { language: chosenLanguage() },
        csrfToken: sessionRef.current?.csrf_token,
      },
    );
    return result.detail;
  }, []);

  const resendFromLink = useCallback(async (uid: string, token: string) => {
    const current = sessionRef.current ?? (await getJson<Session>("session/"));
    const result = await apiFetch<{ detail: string }>(
      "session/confirm/resend/",
      {
        method: "POST",
        body: { uid, token, language: chosenLanguage() },
        csrfToken: current.csrf_token,
        csrfRetry: "any",
      },
    );
    return result.detail;
  }, []);

  const confirm = useCallback(
    async (uid: string, token: string) => {
      const request = ++sequence.current;
      bootstrapAbort.current?.abort();
      bootstrapAbort.current = null;
      setLoading(true);
      setError(null);
      try {
        const current =
          sessionRef.current ?? (await getJson<Session>("session/"));
        const result = await apiFetch<Session>("session/confirm/", {
          method: "POST",
          body: { uid, token },
          csrfToken: current.csrf_token,
          csrfRetry: "any",
        });
        commit(result, request);
      } catch (value) {
        // The confirm page explains its own outcomes; they are not session errors.
        if (!(value instanceof ApiError && CONFIRM_OUTCOMES.has(value.code)))
          failure(value, request);
        throw value;
      } finally {
        if (mounted.current && request === sequence.current) setLoading(false);
      }
    },
    [commit, failure],
  );

  const changePassword = useCallback(
    async (details: {
      current_password: string;
      new_password: string;
      new_password_confirm: string;
    }) => {
      const request = ++sequence.current;
      bootstrapAbort.current?.abort();
      bootstrapAbort.current = null;
      setLoading(true);
      setError(null);
      try {
        const result = await apiFetch<Session>("account/password/", {
          method: "POST",
          body: details,
          csrfToken: sessionRef.current?.csrf_token,
        });
        commit(result, request);
      } catch (value) {
        failure(value, request);
        throw value;
      } finally {
        if (mounted.current && request === sequence.current) setLoading(false);
      }
    },
    [commit, failure],
  );

  return (
    <SessionContext.Provider
      value={{
        session,
        user: session?.user ?? anonymousUser,
        capabilities: session?.capabilities ?? anonymousCapabilities,
        csrfToken: session?.csrf_token ?? null,
        loading,
        error,
        refresh,
        login,
        register,
        confirm,
        requestPasswordReset,
        resetPassword,
        resendConfirmation,
        resendFromLink,
        changePassword,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context)
    throw new Error("useSession must be used within SessionProvider.");
  return context;
}

function AccountStory() {
  useI18n();
  const { ref, active } = useDecorationActive<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className="account-story"
      aria-hidden="true"
      data-active={active}
    >
      <span className="account-story-label">{t("YOUR IZ2 WORKSPACE")}</span>
      <div className="account-orbit">
        <span />
        <span />
        <span />
        <NetworkIcon />
      </div>
      <h2>{t("Your view, saved.")}</h2>
      <p>
        {t(
          "Keep your graph layout in your account and reopen it on another browser or device.",
        )}
      </p>
      <span className="account-story-note">
        <CheckIcon /> {t("Node positions and zoom")}
      </span>
      <span className="account-story-note">
        <CheckIcon /> {t("Selected nodes and relationship filters")}
      </span>
    </div>
  );
}

export type AccountMode = "login" | "register";

/** Link to the emailed password reset (a plain link: the form also renders outside the router). */
export function ForgotPasswordHint() {
  useI18n();
  return (
    <p className="account-forgot">
      <KeyRoundIcon aria-hidden="true" />
      <span>
        <a href="/app/reset-password">{t("Forgot your password?")}</a>{" "}
        {t("We will email you a link to choose a new one.")}
      </span>
    </p>
  );
}

/**
 * Sign in or sign up: tabs, fields and errors. Used by the dialog and by the
 * signed-out profile page. `active` going false clears every value.
 */
export function AccountForm({
  active = true,
  initialMode = "login",
  idPrefix = "account",
  onDone,
  firstInputRef,
  heading,
}: {
  active?: boolean;
  initialMode?: AccountMode;
  idPrefix?: string;
  onDone?: () => void;
  firstInputRef?: RefObject<HTMLInputElement | null>;
  heading?: (mode: AccountMode) => ReactNode;
}) {
  useI18n();
  const { login, register, loading } = useSession();
  const [mode, setMode] = useState<AccountMode>(initialMode);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FieldErrors>({});
  const [pending, setPending] = useState(false);
  const generation = useRef(0);
  const busy = pending || loading;
  const registering = mode === "register";
  const id = (name: string) => idPrefix + "-" + name;

  useEffect(() => {
    generation.current++;
    setMode(initialMode);
    setPassword("");
    setFields({});
    setError(null);
    setPending(false);
    if (!active) {
      setUsername("");
      setEmail("");
    }
    return () => {
      generation.current++;
    };
  }, [active, initialMode]);

  function switchMode(next: AccountMode) {
    if (busy || mode === next) return;
    setMode(next);
    setPassword("");
    setError(null);
    setFields({});
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setFields({});
    const request = ++generation.current;
    setPending(true);
    try {
      if (registering) {
        await register({
          username: username.trim(),
          email: email.trim(),
          password,
        });
      } else {
        await login(username.trim(), password);
      }
      if (request === generation.current) onDone?.();
    } catch (value) {
      if (request === generation.current) {
        const result = accountErrors(
          value,
          registering
            ? "Could not create your account. Try again."
            : "Could not sign in. Try again.",
        );
        setError(result.message);
        setFields(result.fields);
      }
    } finally {
      if (request === generation.current) {
        setPassword("");
        setPending(false);
      }
    }
  }

  const fieldError = (name: string) =>
    fields[name] ? (
      <span className="account-field-error" id={id(name + "-error")}>
        {translateAccountMessage(fields[name])}
      </span>
    ) : null;
  const describe = (name: string, note?: string) =>
    fields[name] ? id(name + "-error") : note;

  return (
    <div className="account-access">
      <div
        className="account-tabs"
        role="tablist"
        aria-label={t("Account access")}
      >
        {(["login", "register"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={id("tab-" + tab)}
            aria-selected={mode === tab}
            aria-controls={id("form-panel")}
            tabIndex={mode === tab ? 0 : -1}
            disabled={busy}
            onClick={() => switchMode(tab)}
            onKeyDown={(event) => {
              if (
                ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              ) {
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? "login"
                    : event.key === "End"
                      ? "register"
                      : mode === "login"
                        ? "register"
                        : "login";
                switchMode(next);
                document.getElementById(id("tab-" + next))?.focus();
              }
            }}
          >
            {tab === "login" ? t("Sign in") : t("Sign up")}
          </button>
        ))}
      </div>
      {heading?.(mode)}
      <div
        id={id("form-panel")}
        role="tabpanel"
        aria-labelledby={id("tab-" + mode)}
      >
        <form
          className="account-form"
          onSubmit={submit}
          aria-busy={busy}
          noValidate={false}
        >
          <div className="account-field">
            <label htmlFor={id("username")}>
              {registering ? t("Username") : t("Username or email")}
            </label>
            <input
              id={id("username")}
              ref={firstInputRef}
              name="username"
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              maxLength={registering ? 150 : 254}
              required
              disabled={busy}
              aria-invalid={Boolean(fields.username)}
              aria-describedby={describe(
                "username",
                registering ? id("username-note") : undefined,
              )}
              placeholder={
                registering
                  ? t("For example, a.serikova")
                  : t("Username or you@example.com")
              }
            />
            {registering && !fields.username && (
              <span className="account-field-hint" id={id("username-note")}>
                {t("Shown in your workspace. It cannot contain @.")}
              </span>
            )}
            {fieldError("username")}
          </div>
          {registering && (
            <div className="account-field">
              <label htmlFor={id("email")}>{t("Email")}</label>
              <input
                id={id("email")}
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
                required
                disabled={busy}
                aria-invalid={Boolean(fields.email)}
                aria-describedby={describe("email", id("email-note"))}
                placeholder={t("you@example.com")}
              />
              {!fields.email && (
                <span className="account-field-hint" id={id("email-note")}>
                  {t("Private. You can also sign in with it.")}
                </span>
              )}
              {fieldError("email")}
            </div>
          )}
          <PasswordField
            id={id("password")}
            label={t("Password")}
            name="password"
            value={password}
            onChange={setPassword}
            autoComplete={registering ? "new-password" : "current-password"}
            minLength={registering ? 8 : undefined}
            disabled={busy}
            invalid={Boolean(fields.password)}
            describedBy={describe(
              "password",
              registering ? id("password-strength") : undefined,
            )}
            placeholder={
              registering
                ? t("At least 8 characters")
                : t("Enter your password")
            }
          >
            {registering && !fields.password && (
              <PasswordStrength
                id={id("password-strength")}
                password={password}
                context={[username, email]}
              />
            )}
            {fieldError("password")}
          </PasswordField>
          {error && (
            <p className="form-error" role="alert">
              {translateAccountMessage(error)}
            </p>
          )}
          <button
            className="button button-primary"
            type="submit"
            disabled={busy}
          >
            {busy
              ? t("Connecting…")
              : registering
                ? t("Create account")
                : t("Sign in")}
            <ArrowRightIcon aria-hidden="true" />
          </button>
        </form>
      </div>
      {registering ? (
        <p className="account-footnote">
          <UserIcon aria-hidden="true" />
          <span>
            {t(
              "You are signed in right away. We also email a link to confirm the address.",
            )}
          </span>
        </p>
      ) : (
        <ForgotPasswordHint />
      )}
    </div>
  );
}

export function LoginDialog({
  open,
  onOpenChange,
  initialMode = "login",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: AccountMode;
}) {
  useI18n();
  const { loading } = useSession();
  const usernameInput = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const queuedFocus = useRef(false);

  useEffect(() => {
    if (!open) queuedFocus.current = false;
    if (open && !loading && queuedFocus.current && usernameInput.current) {
      usernameInput.current.focus();
      queuedFocus.current = false;
    }
  }, [open, loading]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="login-overlay account-overlay" />
        <Dialog.Content
          className="login-dialog account-dialog"
          onOpenAutoFocus={(event) => {
            returnFocus.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            event.preventDefault();
            queuedFocus.current = true;
            if (usernameInput.current && !usernameInput.current.disabled) {
              usernameInput.current.focus();
              queuedFocus.current = false;
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocus.current?.isConnected) returnFocus.current.focus();
          }}
        >
          <AccountStory />
          <div className="account-dialog-body">
            <AccountForm
              active={open}
              initialMode={initialMode}
              firstInputRef={usernameInput}
              onDone={() => onOpenChange(false)}
              heading={(mode) => (
                <div className="account-dialog-heading">
                  <Dialog.Title>
                    {mode === "register"
                      ? t("Create your IZ2 account")
                      : t("Sign in to your workspace")}
                  </Dialog.Title>
                  <Dialog.Description>
                    {mode === "register"
                      ? t(
                          "Save graph layouts to your account and reopen them on another browser or device.",
                        )
                      : t(
                          "Restore your saved node positions, selection and relationship filters across browsers and devices.",
                        )}
                  </Dialog.Description>
                </div>
              )}
            />
            <Dialog.Close
              className="icon-button dialog-close account-dialog-close"
              aria-label={t("Close account dialog")}
            >
              <XIcon aria-hidden="true" />
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
