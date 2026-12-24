import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { translate as t, useI18n } from "../../i18n";
import { projectInfo } from "../../lib/projectInfo";
import { BrandMark } from "../BrandMark";
import { LanguageMenu } from "../controls/LanguageMenu";
import { ThemeButton } from "../controls/ThemeButton";
import { useMotionPreferences } from "../MotionPreferences";
import { LoginDialog } from "../Session";
import "../controls/controls.css";
import "./public.css";

/** Signed-in readers see the introduction at "/welcome", guests at "/". */
export const useMember = () => useLocation().pathname === "/welcome";

type AccountMode = "login" | "register";
const AccountContext = createContext<(mode: AccountMode) => void>(() => {});
/** Opens the sign-in or sign-up form, or the overview once signed in. */
export const useAccountDialog = () => useContext(AccountContext);

function Header({ onSignIn }: { onSignIn: () => void }) {
  const member = useMember();
  const home = member ? "/welcome" : "/";
  return (
    <header className="lp-header">
      <Link to={home} className="lp-logo" aria-label={t("IZ2 overview")}>
        <BrandMark />
      </Link>
      <nav aria-label={t("On this page")}>
        <Link to={home + "#example"}>{t("Example")}</Link>
        <Link to={home + "#how"}>{t("How it works")}</Link>
        <Link to={home + "#sources"}>{t("Sources")}</Link>
        <NavLink to="/about">{t("About")}</NavLink>
      </nav>
      <div className="lp-header-actions">
        <ThemeButton />
        <LanguageMenu />
        {member ? (
          <Link to="/" className="ui-button">
            {t("Overview")}
          </Link>
        ) : (
          <button type="button" className="ui-button" onClick={onSignIn}>
            {t("Sign in")}
          </button>
        )}
      </div>
    </header>
  );
}

export function Outside({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

function Footer() {
  const home = useMember() ? "/welcome" : "/";
  return (
    <footer className="lp-footer">
      <div className="lp-footer-columns">
        <div>
          <BrandMark />
          <p>{t("Relationship review for Kazakhstan public procurement.")}</p>
        </div>
        <nav aria-labelledby="lp-footer-site">
          <h2 id="lp-footer-site">{t("Website")}</h2>
          <Link to={home + "#example"}>{t("Example")}</Link>
          <Link to={home + "#how"}>{t("How it works")}</Link>
          <Link to={home + "#sources"}>{t("Sources")}</Link>
          <Link to="/about">{t("About")}</Link>
        </nav>
        <section aria-labelledby="lp-footer-project">
          <h2 id="lp-footer-project">{t("Project")}</h2>
          <Outside href={projectInfo.repositoryUrl}>GitHub</Outside>
          <Outside href="/api/v1/docs/">{t("API documentation")}</Outside>
          <Outside href="/static/frontend/third-party-notices.txt">
            {t("Component credits")}
          </Outside>
        </section>
        <section aria-labelledby="lp-footer-contact">
          <h2 id="lp-footer-contact">{t("Contact")}</h2>
          <a href={`mailto:${projectInfo.email}`}>
            <small>{t("Developer")}</small>
            {projectInfo.email}
          </a>
          <Outside href={projectInfo.telegramUrl}>
            <small>Telegram</small>@{projectInfo.telegramUrl.split("/").pop()}
          </Outside>
        </section>
      </div>
      <div className="lp-footer-end">
        <span>
          {t("A link is a reason to check, not proof of a violation.")}
        </span>
        <span>
          {t("Thesis project, {university}, 2026", {
            university: projectInfo.university,
          })}
        </span>
      </div>
    </footer>
  );
}

/** The frame of pages a guest reads: header, footer and the account form. */
export function PublicPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  useI18n();
  const { pathname, hash, key } = useLocation();
  const { enabled } = useMotionPreferences();
  const [account, setAccount] = useState<AccountMode | null>(null);
  // The closing dialog keeps its form while it fades out.
  const [mode, setMode] = useState<AccountMode>("login");
  const member = useMember();
  const navigate = useNavigate();
  const open = (next: AccountMode) => {
    if (member) return navigate("/");
    setMode(next);
    setAccount(next);
  };
  useEffect(() => {
    document.title = title;
  }, [title]);
  useLayoutEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: "instant" });
    // `key` changes with every click, so the same link scrolls again.
  }, [pathname, hash, key]);
  return (
    <AccountContext.Provider value={open}>
      <div className={"ui lp" + (enabled ? " is-lively" : "")}>
        <a href="#lp-main" className="skip-link">
          {t("Skip to content")}
        </a>
        <Header onSignIn={() => open("login")} />
        <main id="lp-main" tabIndex={-1}>
          {children}
        </main>
        <Footer />
        <LoginDialog
          open={account !== null}
          onOpenChange={(next) => !next && setAccount(null)}
          initialMode={mode}
        />
      </div>
    </AccountContext.Provider>
  );
}
