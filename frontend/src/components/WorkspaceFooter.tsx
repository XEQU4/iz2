import { translate as t, useI18n } from "../i18n";
import { Link } from "react-router-dom";
import { ArrowTopRightIcon } from "@radix-ui/react-icons";
import { BrandLink } from "./BrandMark";
import { projectInfo, projectSources } from "../lib/projectInfo";
import "./WorkspaceFooter.css";

const workspaceLinks = [
  { to: "/", label: "Overview" },
  { to: "/clusters", label: "Relationship groups" },
  { to: "/companies", label: "Companies" },
  { to: "/people", label: "People" },
  { to: "/contracts", label: "Contracts" },
  { to: "/about", label: "About Us" },
] as const;

/** An external link that opens in a new tab with a small corner arrow. */
function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowTopRightIcon aria-hidden="true" />
    </a>
  );
}

/**
 * One compact footer for every page: brand, workspace links, project links
 * and contacts, then a single line with the year, status and data sources.
 */
export function WorkspaceFooter() {
  useI18n();
  const telegram = projectInfo.telegramUrl.split("/").pop();
  return (
    <footer className="iz2-footer" aria-label={t("Project information")}>
      <div className="iz2-footer__inner">
        <div className="iz2-footer__columns">
          <div className="iz2-footer__brand">
            <BrandLink className="iz2-footer__logo" />
            <p>{t("Relationship review for Kazakhstan public procurement.")}</p>
          </div>

          <nav
            className="iz2-footer__column"
            aria-labelledby="footer-workspace-title"
          >
            <h2 id="footer-workspace-title">{t("Workspace")}</h2>
            <ul>
              {workspaceLinks.map(({ to, label }) => (
                <li key={to}>
                  <Link to={to}>{t(label)}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <section
            className="iz2-footer__column"
            aria-labelledby="footer-project-title"
          >
            <h2 id="footer-project-title">{t("Project")}</h2>
            <ul>
              <li>
                <External href={projectInfo.repositoryUrl}>GitHub</External>
              </li>
              <li>
                <External href="/api/v1/docs/">
                  {t("API documentation")}
                </External>
              </li>
              <li>
                <External href="/static/frontend/third-party-notices.txt">
                  {t("Component credits")}
                </External>
              </li>
              <li>
                <External href={projectInfo.universityUrl}>AITU</External>
              </li>
            </ul>
          </section>

          <section
            className="iz2-footer__column iz2-footer__contact"
            aria-labelledby="footer-contact-title"
          >
            <h2 id="footer-contact-title">{t("Contact")}</h2>
            <ul>
              <li>
                <span className="iz2-footer__label">{t("Developer")}</span>
                <a href={`mailto:${projectInfo.email}`}>{projectInfo.email}</a>
              </li>
              <li>
                <span className="iz2-footer__label">
                  {t("Article")} · {projectInfo.articleAuthor}
                </span>
                <a href={`mailto:${projectInfo.articleEmail}`}>
                  {projectInfo.articleEmail}
                </a>
              </li>
              <li>
                <span className="iz2-footer__label">Telegram</span>
                <External
                  href={projectInfo.telegramUrl}
                >{`@${telegram}`}</External>
              </li>
            </ul>
          </section>
        </div>

        <div className="iz2-footer__bottom">
          <p>
            © {new Date().getFullYear()} IZ2 ·{" "}
            {t("Educational thesis prototype").toLocaleLowerCase()} ·{" "}
            {t("Saved evidence supports review, not conclusions.")}
          </p>
          <p className="iz2-footer__sources">
            {t("Data:")}{" "}
            {projectSources.map(({ name, domain, url }, index) => (
              <span key={url}>
                {index > 0 && " · "}
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={t(name)}
                >
                  {domain}
                </a>
              </span>
            ))}
          </p>
        </div>
      </div>
    </footer>
  );
}

export default WorkspaceFooter;
