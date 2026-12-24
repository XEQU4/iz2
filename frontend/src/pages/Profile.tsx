import {
  ArrowRightIcon,
  CircleCheckIcon,
  LockIcon,
  LogOutIcon,
  MonitorIcon,
  NetworkIcon,
  RefreshCwIcon,
  SmartphoneIcon,
  XIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import { AccountForm, useSession } from "../components/Session";
import { Monogram } from "../components/design/DirectoryKit";
import {
  PasswordField,
  PasswordMatch,
  PasswordStrength,
} from "../components/forms/PasswordField";
import { PageState, Pagination } from "../components/ui";
import {
  accountErrors,
  translateAccountMessage,
  type FieldErrors,
} from "../lib/accountForms";
import {
  apiFetch,
  formatCount,
  formatDate,
  formatDateTime,
  queryPath,
  useApi,
} from "../lib/api";
import type {
  AccountProfile,
  AccountSavedView,
  AccountSession,
  Paginated,
} from "../lib/types";
import { AppearanceSettings } from "../components/AppearanceSettings";
import { PagePart, PageParts } from "./ProfileKit";
import { Deepo } from "../components/deepo/Deepo";
import "./Profile.css";

function SavedGraphViews() {
  useI18n();
  const { csrfToken, user } = useSession();
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [user.id],
  );
  const views = useApi<Paginated<AccountSavedView>>(
    queryPath("account/views/", { page, page_size: 6 }),
  );
  async function remove(view: AccountSavedView) {
    if (pending.current) return;
    const abort = new AbortController();
    pending.current = abort;
    setRemoving(view.cluster_uuid);
    setNotice("");
    try {
      await apiFetch("clusters/" + view.cluster_uuid + "/view/", {
        method: "DELETE",
        csrfToken,
        signal: abort.signal,
        body: { revision: view.revision },
      });
      if (abort.signal.aborted) return;
      setNotice(
        "Saved view removed. The group is still available in Relationship groups.",
      );
      if (page > 1 && views.data?.results.length === 1) setPage(page - 1);
      else views.reload();
    } catch (error) {
      if (!abort.signal.aborted)
        setNotice(
          error instanceof Error
            ? error.message + " Refresh saved views before trying again."
            : "Could not remove this view. Refresh and try again.",
        );
    } finally {
      if (pending.current === abort) pending.current = null;
      if (!abort.signal.aborted) setRemoving(null);
    }
  }
  return (
    <section
      className="profile-saved-views"
      aria-labelledby="profile-saved-title"
    >
      <div className="profile-saved-heading">
        <div>
          <h2 id="profile-saved-title">{t("Your graph views")}</h2>
          <p>
            {t(
              "Reopen the last view you saved for each group, including node positions, zoom, selection and filters.",
            )}
          </p>
        </div>
        <button
          className="gp-button is-main"
          type="button"
          onClick={views.reload}
          disabled={views.loading}
          aria-label={t("Refresh saved graph views")}
        >
          <RefreshCwIcon aria-hidden="true" /> {t("Refresh")}
        </button>
      </div>
      <PageState
        loading={views.loading && !views.data}
        error={views.error}
        onRetry={views.reload}
      />
      {notice && (
        <p role="status" className="profile-view-notice">
          {translateAccountMessage(notice)}
        </p>
      )}
      {views.data &&
        !views.error &&
        (views.data.count === 0 ? (
          <div className="profile-views-empty">
            <span className="profile-views-deepo">
              <Deepo act="left" />
            </span>
            <div>
              <h3>{t("No graph views saved yet.")}</h3>
              <p>
                {t(
                  "Open a relationship group, arrange or pin nodes, choose filters, then click",
                )}{" "}
                <strong>{t("Save view")}</strong>
                {t(
                  ". Return here to reopen it on any browser or device where you sign in.",
                )}
              </p>
              <Link className="ui-button" to="/clusters">
                {t("Explore relationship groups")}{" "}
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="profile-view-list">
              {views.data.results.map((view) => (
                <article key={view.cluster_uuid} className="profile-view-card">
                  <div className="profile-view-label">
                    <span>
                      <NetworkIcon aria-hidden="true" /> {t("Graph v")}
                      {view.saved_snapshot_version}
                    </span>
                    {!view.cluster_is_active ? (
                      <span className="profile-view-status">
                        {t("Archived group")}
                      </span>
                    ) : view.current_snapshot_version !== null &&
                      view.current_snapshot_version !==
                        view.saved_snapshot_version ? (
                      <span className="profile-view-status">
                        {t("Newer graph available")}
                      </span>
                    ) : null}
                  </div>
                  <h3>{view.cluster_name}</h3>
                  <p>
                    {t("Saved")} {formatDateTime(view.updated_at)}
                  </p>
                  <div className="profile-view-actions">
                    <button
                      type="button"
                      className="gp-button"
                      disabled={removing !== null || views.loading}
                      aria-label={t("Remove saved view for {name}", {
                        name: view.cluster_name,
                      })}
                      onClick={() => void remove(view)}
                    >
                      <XIcon aria-hidden="true" />
                      {removing === view.cluster_uuid
                        ? t("Removing…")
                        : t("Remove")}
                    </button>
                    <Link
                      className="gp-button is-main"
                      to={
                        "/clusters/" +
                        view.cluster_uuid +
                        "?version=" +
                        view.saved_snapshot_version
                      }
                    >
                      {t("Open saved view")}{" "}
                      <ArrowRightIcon aria-hidden="true" />
                    </Link>
                    {view.current_snapshot_version !== null &&
                      view.current_snapshot_version !==
                        view.saved_snapshot_version && (
                        <Link
                          className="profile-current-graph"
                          to={"/clusters/" + view.cluster_uuid}
                        >
                          {t("Open current graph")}{" "}
                          <ArrowRightIcon aria-hidden="true" />
                        </Link>
                      )}
                  </div>
                </article>
              ))}
            </div>
            <div className="profile-view-pagination">
              <span>
                {t(
                  views.data.count === 1
                    ? "{count} saved view"
                    : "{count} saved views",
                  { count: formatCount(views.data.count) },
                )}
              </span>
              {views.data.count > 6 && (
                <Pagination
                  page={page}
                  total={views.data.count}
                  pageSize={6}
                  onPage={setPage}
                />
              )}
            </div>
          </>
        ))}
    </section>
  );
}

function sessionIcon(device: string) {
  return /\b(iOS|iPadOS|Android)\b/.test(device) ? (
    <SmartphoneIcon aria-hidden="true" />
  ) : (
    <MonitorIcon aria-hidden="true" />
  );
}

function ActiveSessions() {
  useI18n();
  const { csrfToken } = useSession();
  const sessions = useApi<AccountSession[]>("account/sessions/");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const list = Array.isArray(sessions.data) ? sessions.data : null;
  const others = list?.filter((item) => !item.current).length ?? 0;

  async function revokeOthers() {
    if (pending || others === 0) return;
    setPending(true);
    setNotice(null);
    setError(null);
    try {
      const result = await apiFetch<{ revoked: number }>(
        "account/sessions/revoke-others/",
        { method: "POST", csrfToken },
      );
      if (!alive.current) return;
      setNotice(
        result.revoked === 0
          ? t("No other devices were signed in.")
          : t("Signed out on other devices: {count}.", {
              count: formatCount(result.revoked),
            }),
      );
      sessions.reload();
    } catch (value) {
      if (alive.current)
        setError(
          value instanceof Error
            ? value.message
            : "Could not sign out other devices. Try again.",
        );
    } finally {
      if (alive.current) setPending(false);
    }
  }

  return (
    <section className="account-card" aria-labelledby="profile-sessions-title">
      <div className="profile-panel-heading">
        <div>
          <h2 id="profile-sessions-title">{t("Active sessions")}</h2>
          <p>
            {t(
              "Browsers and devices signed in to this account. Changing your password signs out all of them except this one.",
            )}
          </p>
        </div>
      </div>
      <PageState
        loading={sessions.loading && !sessions.data}
        error={sessions.error}
        onRetry={sessions.reload}
      />
      {list && !sessions.error && (
        <ul className="profile-session-list">
          {list.map((item) => (
            <li key={item.id} data-current={item.current}>
              <span className="profile-session-icon">
                {sessionIcon(item.device)}
              </span>
              <div>
                <strong>
                  {item.device === "Unknown device"
                    ? t("Unknown device")
                    : item.device.replace(" on ", " · ")}
                  {item.current && (
                    <span className="profile-session-current">
                      {t("This device")}
                    </span>
                  )}
                </strong>
                <span>
                  {item.current
                    ? t("Active now")
                    : t("Last active {time}", {
                        time: formatDateTime(item.last_active_at),
                      })}
                  {item.signed_in_at && (
                    <>
                      {" · "}
                      {t("Signed in {time}", {
                        time: formatDateTime(item.signed_in_at),
                      })}
                    </>
                  )}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {notice && (
        <p className="profile-success" role="status">
          <CircleCheckIcon aria-hidden="true" /> {notice}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {translateAccountMessage(error)}
        </p>
      )}
      {list && !sessions.error && (
        <div className="profile-form-actions">
          <button
            className="gp-button is-main"
            type="button"
            disabled={pending || others === 0}
            aria-describedby="profile-sessions-note"
            onClick={() => void revokeOthers()}
          >
            <LogOutIcon aria-hidden="true" />
            {pending ? t("Signing out…") : t("Sign out on other devices")}
          </button>
          <span id="profile-sessions-note" className="account-field-hint">
            {others === 0
              ? t("Only this device is signed in.")
              : t("This device stays signed in.")}
          </span>
        </div>
      )}
    </section>
  );
}

export function Profile() {
  useI18n();
  const { user, loading, csrfToken, refresh, changePassword, logout } =
    useSession();
  const profile = useApi<AccountProfile>(
    user.role === "anonymous" ? null : "account/profile/",
  );
  const [username, setUsername] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState<
    "username" | "password" | "logout" | null
  >(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [nameFields, setNameFields] = useState<FieldErrors>({});
  const [passwordFields, setPasswordFields] = useState<FieldErrors>({});
  const [nameSaved, setNameSaved] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const version = useRef(0);
  const busy = loading || pending !== null;

  // Before the paint: afterwards it could overwrite what is already typed.
  useLayoutEffect(() => {
    if (profile.data) setUsername(profile.data.username);
  }, [profile.data?.username]);
  useEffect(
    () => () => {
      version.current++;
    },
    [],
  );

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const request = ++version.current;
    setPending("username");
    setNameError(null);
    setNameFields({});
    setNameSaved(false);
    try {
      await apiFetch<AccountProfile>("account/profile/", {
        method: "PATCH",
        csrfToken,
        body: { username: username.trim() },
      });
      await refresh();
      if (request === version.current) {
        profile.reload();
        setNameSaved(true);
      }
    } catch (value) {
      if (request === version.current) {
        const result = accountErrors(
          value,
          "Your username could not be saved.",
        );
        setNameError(result.message);
        setNameFields(result.fields);
      }
    } finally {
      if (request === version.current) setPending(null);
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setPasswordError(null);
    setPasswordFields({});
    setPasswordSaved(false);
    if (newPassword !== confirmation) {
      setPasswordFields({ new_password_confirm: "Passwords do not match." });
      setPasswordError("Check the highlighted field.");
      return;
    }
    const request = ++version.current;
    setPending("password");
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirm: confirmation,
      });
      if (request === version.current) setPasswordSaved(true);
    } catch (value) {
      if (request === version.current) {
        const result = accountErrors(
          value,
          "Your password could not be changed.",
        );
        setPasswordError(result.message);
        setPasswordFields(result.fields);
      }
    } finally {
      if (request === version.current) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmation("");
        setPending(null);
      }
    }
  }

  async function signOut() {
    if (busy) return;
    const request = ++version.current;
    setPending("logout");
    setLogoutError(null);
    try {
      await logout();
    } catch (value) {
      if (request === version.current)
        setLogoutError(
          value instanceof Error
            ? value.message
            : "Sign out failed. Try again.",
        );
    } finally {
      if (request === version.current) setPending(null);
    }
  }

  if (loading && !profile.data && user.role !== "anonymous")
    return <PageState loading />;
  if (user.role === "anonymous")
    return (
      <div className="ui ls dt account-page">
        <div className="auth">
          <span className="auth-deepo">
            <Deepo />
          </span>
          <h1>{t("Your account starts here.")}</h1>
          <p>
            {t(
              "Sign in or create an account to keep graph positions, selected nodes and relationship filters across browsers and devices. Guest views stay only in this browser.",
            )}
          </p>
          <section className="auth-card">
            <AccountForm idPrefix="profile-access" />
          </section>
        </div>
        <AppearanceSettings />
      </div>
    );
  if (!profile.data)
    return (
      <PageState
        loading={profile.loading}
        error={profile.error}
        onRetry={profile.reload}
      />
    );
  const account = profile.data;
  const nameUnchanged = username.trim() === account.username;
  const fieldError = (fields: FieldErrors, name: string) =>
    fields[name] ? (
      <span className="account-field-error" id={"profile-" + name + "-error"}>
        {translateAccountMessage(fields[name])}
      </span>
    ) : null;

  return (
    <div className="ui ls dt account-page">
      <header className="profile-head">
        <Monogram name={account.username} round />
        <div className="profile-head-text">
          <h1>
            {user.username ?? account.username}
            {account.role === "staff" && (
              <span className="account-role">{t("Staff")}</span>
            )}
          </h1>
          <p className="profile-tags">
            <span>
              {account.email || t("No email recorded for this account")}
            </span>
            <span>
              {" "}
              {t("Joined")} {formatDate(account.date_joined)}
            </span>
          </p>
        </div>
        <div className="account-sign-out">
          <button
            className="gp-button is-main"
            type="button"
            disabled={busy}
            onClick={() => void signOut()}
          >
            <LogOutIcon aria-hidden="true" />
            {pending === "logout" ? t("Signing out…") : t("Sign out")}
          </button>
          {logoutError && (
            <p className="form-error" role="alert">
              {translateAccountMessage(logoutError)}
            </p>
          )}
        </div>
      </header>
      <PageParts
        label={t("Account sections")}
        parts={[
          { id: "views", title: t("Graph views") },
          { id: "account", title: t("Account") },
          { id: "sessions", title: t("Devices") },
          { id: "appearance", title: t("Appearance") },
        ]}
      >
        <PagePart name="views">
          <SavedGraphViews />
        </PagePart>
        <PagePart name="account">
          <div className="account-grid">
            <section
              className="account-card"
              aria-labelledby="profile-details-title"
            >
              <div className="profile-panel-heading">
                <div>
                  <h2 id="profile-details-title">{t("Account details")}</h2>
                  <p>
                    {t(
                      "Your username names your workspace. Sign in with it or with your email.",
                    )}
                  </p>
                </div>
              </div>
              <form
                className="account-form"
                onSubmit={saveUsername}
                aria-busy={pending === "username"}
              >
                <div className="account-field">
                  <label htmlFor="profile-username">{t("Username")}</label>
                  <input
                    id="profile-username"
                    name="username"
                    value={username}
                    onChange={(event) => {
                      setUsername(event.target.value);
                      setNameSaved(false);
                    }}
                    maxLength={150}
                    autoComplete="username"
                    autoCapitalize="off"
                    spellCheck={false}
                    required
                    disabled={busy}
                    aria-invalid={Boolean(nameFields.username)}
                    aria-describedby={
                      nameFields.username ? "profile-username-error" : undefined
                    }
                  />
                  {fieldError(nameFields, "username")}
                </div>
                <div className="account-field">
                  <label htmlFor="profile-email">
                    {t("Email")} <LockIcon aria-hidden="true" />
                  </label>
                  <input
                    id="profile-email"
                    value={account.email}
                    type={account.email ? "email" : "text"}
                    placeholder={t("No email recorded for this account")}
                    readOnly
                    aria-describedby="profile-email-note"
                  />
                  <span id="profile-email-note" className="account-field-hint">
                    {t("Your email cannot be changed here.")}
                  </span>
                  <EmailStatus
                    confirmed={user.email_confirmed ?? account.email_confirmed}
                  />
                </div>
                {nameError && (
                  <p className="form-error" role="alert">
                    {translateAccountMessage(nameError)}
                  </p>
                )}
                {nameSaved && (
                  <p className="profile-success" role="status">
                    <CircleCheckIcon aria-hidden="true" />{" "}
                    {t("Your username has been saved.")}
                  </p>
                )}
                <div className="profile-form-actions">
                  <button
                    className="ui-button"
                    type="submit"
                    disabled={busy || nameUnchanged || !username.trim()}
                    aria-describedby="profile-username-save-note"
                  >
                    {pending === "username" ? t("Saving…") : t("Save username")}
                    <ArrowRightIcon aria-hidden="true" />
                  </button>
                  <span
                    id="profile-username-save-note"
                    className="account-field-hint"
                  >
                    {nameUnchanged
                      ? t("Edit the username to save a new one.")
                      : !username.trim()
                        ? t("Enter a username.")
                        : t("Unsaved change.")}
                  </span>
                </div>
              </form>
            </section>
            <section
              className="account-card"
              aria-labelledby="profile-password-title"
            >
              <div className="profile-panel-heading">
                <div>
                  <h2 id="profile-password-title">{t("Password")}</h2>
                  <p>{t("Choose a strong password that you use only here.")}</p>
                </div>
              </div>
              <form
                className="account-form"
                onSubmit={savePassword}
                aria-busy={pending === "password"}
              >
                <PasswordField
                  id="profile-current-password"
                  label={t("Current password")}
                  name="current_password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(value) => {
                    setCurrentPassword(value);
                    setPasswordSaved(false);
                  }}
                  disabled={busy}
                  invalid={Boolean(passwordFields.current_password)}
                  describedBy={
                    passwordFields.current_password
                      ? "profile-current_password-error"
                      : undefined
                  }
                >
                  {fieldError(passwordFields, "current_password")}
                </PasswordField>
                <PasswordField
                  id="profile-new-password"
                  label={t("New password")}
                  name="new_password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(value) => {
                    setNewPassword(value);
                    setPasswordSaved(false);
                  }}
                  minLength={8}
                  disabled={busy}
                  invalid={Boolean(passwordFields.new_password)}
                  describedBy={
                    passwordFields.new_password
                      ? "profile-new_password-error"
                      : "profile-password-strength"
                  }
                >
                  {!passwordFields.new_password && (
                    <PasswordStrength
                      id="profile-password-strength"
                      password={newPassword}
                      context={[account.username, account.email]}
                    />
                  )}
                  {fieldError(passwordFields, "new_password")}
                </PasswordField>
                <PasswordField
                  id="profile-confirm-password"
                  label={t("Confirm new password")}
                  name="new_password_confirm"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(value) => {
                    setConfirmation(value);
                    setPasswordSaved(false);
                  }}
                  minLength={8}
                  disabled={busy}
                  invalid={Boolean(passwordFields.new_password_confirm)}
                  describedBy={
                    passwordFields.new_password_confirm
                      ? "profile-new_password_confirm-error"
                      : "profile-password-match"
                  }
                >
                  {!passwordFields.new_password_confirm && (
                    <PasswordMatch
                      id="profile-password-match"
                      password={newPassword}
                      confirmation={confirmation}
                    />
                  )}
                  {fieldError(passwordFields, "new_password_confirm")}
                </PasswordField>
                {passwordError && (
                  <p className="form-error" role="alert">
                    {translateAccountMessage(passwordError)}
                  </p>
                )}
                {passwordSaved && (
                  <p className="profile-success" role="status">
                    <CircleCheckIcon aria-hidden="true" />{" "}
                    {t("Password changed. You are still signed in here.")}
                  </p>
                )}
                <div className="profile-form-actions">
                  <button
                    className="gp-button is-main"
                    type="submit"
                    disabled={busy}
                  >
                    {pending === "password"
                      ? t("Updating…")
                      : t("Change password")}
                    <ArrowRightIcon aria-hidden="true" />
                  </button>
                </div>
              </form>
            </section>
          </div>
        </PagePart>
        <PagePart name="sessions">
          <ActiveSessions />
        </PagePart>
        <PagePart name="appearance">
          <AppearanceSettings />
        </PagePart>
      </PageParts>
    </div>
  );
}
export default Profile;

/** Marks an unconfirmed address and offers the link again; nothing is blocked. */
function EmailStatus({ confirmed }: { confirmed?: boolean | null }) {
  useI18n();
  const { resendConfirmation } = useSession();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">(
    "idle",
  );
  if (confirmed !== false) return null;
  async function resend() {
    setState("sending");
    try {
      await resendConfirmation();
      setState("sent");
    } catch {
      setState("failed");
    }
  }
  return (
    <p className="email-status" role="status">
      <span className="dir-badge dir-badge--caution">
        {t("Email not confirmed")}
      </span>{" "}
      {state === "sent" ? (
        t("We have sent a new link. Check your inbox and spam folder.")
      ) : (
        <button
          className="link-button"
          type="button"
          disabled={state === "sending"}
          onClick={() => void resend()}
        >
          {state === "sending"
            ? t("Sending…")
            : state === "failed"
              ? t("Could not send. Try again.")
              : t("Send the confirmation link again")}
        </button>
      )}
    </p>
  );
}
