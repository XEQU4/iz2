import { ArrowUpRightIcon, ChevronsUpDownIcon, LogInIcon } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { translate as t, useI18n } from "../../i18n";
import { useApi } from "../../lib/api";
import { useAppearance } from "../../lib/appearance";
import { cx, formatCount } from "../../lib/utils";
import type { Cluster, Paginated } from "../../lib/types";
import { BrandMark } from "../BrandMark";
import { Deepo } from "../deepo/Deepo";
import { useSession } from "../Session";
import { currentItem, NAVIGATION } from "./navigation";

/** The menu. `folded` leaves icons only; `onNavigate` closes the phone drawer. */
export function Sidebar({
  folded = false,
  onNavigate,
}: {
  folded?: boolean;
  onNavigate?: () => void;
}) {
  useI18n();
  const { pathname } = useLocation();
  const { session, user, loading } = useSession();
  const { deepo } = useAppearance();
  const signedIn = Boolean(session) && user.role !== "anonymous";
  const groups = useApi<Paginated<Cluster>>(
    signedIn ? "clusters/?page_size=1" : null,
  ).data?.count;
  const current = currentItem(pathname);
  return (
    <div className={cx("side", folded && "is-folded")}>
      <Link to="/" className="side-brand" onClick={onNavigate}>
        <BrandMark compact />
        <span className="side-text">
          <strong>IZ2</strong>
          <small>{t("Links in public procurement")}</small>
        </span>
      </Link>
      <nav className="side-nav" aria-label={t("Main navigation")}>
        {NAVIGATION.map(({ title, items }) => (
          <div key={title}>
            <p className="side-title" aria-hidden={folded || undefined}>
              {t(title)}
            </p>
            {items
              .filter(
                ({ staff, member }) =>
                  (!staff || user.role === "staff") && (!member || signedIn),
              )
              .map((item) => {
                const { path, name, icon: Icon, external } = item;
                const content = (
                  <>
                    <Icon aria-hidden="true" />
                    <span className="side-text">{t(name)}</span>
                  </>
                );
                const hint = folded ? t(name) : undefined;
                if (external)
                  return (
                    <a
                      key={path}
                      href={path}
                      target="_blank"
                      rel="noreferrer"
                      className="side-link"
                      title={hint}
                    >
                      {content}
                      <ArrowUpRightIcon
                        className="side-outside"
                        aria-hidden="true"
                      />
                    </a>
                  );
                return (
                  <NavLink
                    key={path}
                    to={path}
                    end
                    className={cx("side-link", item === current && "is-active")}
                    aria-current={item === current ? "page" : undefined}
                    onClick={onNavigate}
                    title={hint}
                  >
                    {content}
                    {path === "/clusters" && Boolean(groups) && (
                      <span className="side-count">{formatCount(groups)}</span>
                    )}
                  </NavLink>
                );
              })}
          </div>
        ))}
      </nav>
      <div className="side-foot">
        {deepo && signedIn && (
          <Link
            to="/clusters"
            className="side-deepo"
            onClick={onNavigate}
            title={folded ? "Deepo" : undefined}
          >
            <span>
              <Deepo />
            </span>
            <span className="side-text">
              <strong>Deepo</strong>
              <small>
                {groups
                  ? t("{count} groups to review", {
                      count: formatCount(groups),
                    })
                  : t("Looking for links")}
              </small>
            </span>
          </Link>
        )}
        {signedIn ? (
          <Link
            to="/profile"
            className={cx(
              "side-account",
              pathname === "/profile" && "is-active",
            )}
            onClick={onNavigate}
            aria-label={t("Open profile for {username}", {
              username: user.username ?? "",
            })}
          >
            <span className="side-avatar" aria-hidden="true">
              {(user.username ?? "?").slice(0, 2).toUpperCase()}
            </span>
            <span className="side-text">
              <strong>{user.username}</strong>
              <small>
                {user.role === "staff" ? t("Staff") : t("Settings and views")}
              </small>
            </span>
            <ChevronsUpDownIcon aria-hidden="true" />
          </Link>
        ) : (
          <Link to="/login" className="side-link" onClick={onNavigate}>
            <LogInIcon aria-hidden="true" />
            <span className="side-text">{t("Sign in")}</span>
          </Link>
        )}
        {!session && !loading && (
          <p className="side-state" role="status" title={t("API unavailable")}>
            <i />
            <span className="side-text">{t("API unavailable")}</span>
          </p>
        )}
      </div>
    </div>
  );
}
