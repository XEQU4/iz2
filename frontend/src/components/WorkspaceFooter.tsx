import type { ReactNode } from "react";
import { translate as t, useI18n } from "../i18n";
import { projectInfo } from "../lib/projectInfo";
import { APP_VERSION } from "../version";
import "./WorkspaceFooter.css";

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** One quiet line under the workspace; authors and sources are on About. */
export function WorkspaceFooter() {
  useI18n();
  return (
    <footer className="workspace-footer" aria-label={t("Project information")}>
      <span>
        {t("Thesis project, {university}, 2026", {
          university: projectInfo.university,
        })}{" "}
        · v{APP_VERSION}
      </span>
      <nav aria-label={t("Project")}>
        <External href={projectInfo.repositoryUrl}>GitHub</External>
        <External href="/api/v1/docs/">{t("API documentation")}</External>
        <External href="/static/frontend/third-party-notices.txt">
          {t("Component credits")}
        </External>
        <a href={`mailto:${projectInfo.email}`}>{projectInfo.email}</a>
        <External href={projectInfo.telegramUrl}>
          @{projectInfo.telegramUrl.split("/").pop()}
        </External>
      </nav>
    </footer>
  );
}
export default WorkspaceFooter;
