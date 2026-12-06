import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  FolderGit2Icon,
  MailIcon,
  SendIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import type { ComponentType, ReactNode } from "react";
import { BorderGlowLink } from "../components/design/BorderGlowLink";
import { projectInfo } from "../lib/projectInfo";
import "./About.css";

const reviewSteps = [
  {
    title: "Find a participant",
    text: "Search by name or BIN and open the saved profile.",
    label: "Search companies",
    to: "/companies",
  },
  {
    title: "Check the context",
    text: "Review contracts, counterparties, source dates and coverage.",
    label: "Browse contracts",
    to: "/contracts",
  },
  {
    title: "Follow the evidence",
    text: "Open a group, filter its links and inspect what supports each one.",
    label: "Explore groups",
    to: "/clusters",
  },
  {
    title: "Read, then review",
    text: "Read the saved explanation, compare versions and keep your graph layout.",
    label: "Open saved analyses",
    to: "/clusters",
  },
] as const;

const audiences = [
  {
    title: "Procurement reviewers",
    text: "A place to examine participant relationships and decide which records deserve a closer look.",
  },
  {
    title: "Researchers",
    text: "A way to trace a connection to its source, compare saved evidence and keep gaps in coverage visible.",
  },
  {
    title: "Students and learners",
    text: "A working thesis prototype that makes procurement data, graph analysis and explanations easier to explore.",
  },
] as const;

const implemented = [
  "Company, person and procurement contract records with available source context.",
  "Interactive relationship graphs, evidence inspection, saved versions and personal layouts.",
  "Rule-based review priority and saved explanations with remaining checks.",
  "Stored State Revenue Committee (KGD) checks where available; missing and unavailable results remain explicit.",
];

const planned = [
  "Verified court, bankruptcy and restricted-participant integrations.",
  "Richer ownership history and procurement behaviour analysis when supporting records are available.",
  "Independent evaluation and the operational work needed for a future pilot.",
];

const principles = [
  [
    "Inspect the source",
    "Use evidence, dates and coverage to understand what a connection means.",
  ],
  [
    "Keep uncertainty visible",
    "An unavailable check is not a confirmed absence. Similar names alone do not establish identity.",
  ],
  [
    "Return to saved versions",
    "Graphs and explanations share saved evidence. Opening a page does not regenerate them.",
  ],
] as const;

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="about-section" aria-labelledby={id}>
      <h2 id={id} className="section-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ContactRow({
  icon: Icon,
  label,
  value,
  href,
  external = false,
}: {
  icon: ComponentType<{ "aria-hidden"?: boolean | "true" }>;
  label: string;
  value: string;
  href: string;
  external?: boolean;
}) {
  return (
    <a
      className="about-contact-row"
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      <Icon aria-hidden="true" />
      <span className="about-contact-label">{label}</span>
      <span className="about-contact-value">{value}</span>
      {external && (
        <ArrowUpRightIcon aria-hidden="true" className="about-contact-arrow" />
      )}
    </a>
  );
}

export function About() {
  useI18n();
  return (
    <div className="about-page">
      <header className="about-intro">
        <h1 className="page-title">{t("About IZ2")}</h1>
        <p className="page-lede">
          {t(
            "IZ2 brings saved company, contract and relationship records into one workspace for reviewing Kazakhstan public procurement.",
          )}
        </p>
      </header>

      <Section id="about-purpose-title" title={t("Purpose")}>
        <p className="about-text">
          {t(
            "A company record tells part of the story. IZ2 links it with contracts, shared contacts and dated sources, and keeps that evidence next to the result.",
          )}
        </p>
        <p className="about-text about-muted">
          {t(
            "Review priority orders follow-up work. It is not a probability of wrongdoing, and a relationship alone does not establish a violation.",
          )}
        </p>
      </Section>

      <Section id="about-how-title" title={t("How to use IZ2")}>
        <ol className="about-steps">
          {reviewSteps.map(({ title, text, label, to }, index) => (
            <li key={title}>
              <BorderGlowLink className="about-step" to={to}>
                <span className="about-step-index">{index + 1}</span>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
                <span className="about-step-action">
                  {t(label)} <ArrowRightIcon aria-hidden="true" />
                </span>
              </BorderGlowLink>
            </li>
          ))}
        </ol>
        <p className="about-note">
          {t(
            "Browsing only reads saved results; signed-in users can also save their own graph views.",
          )}
        </p>
      </Section>

      <Section id="about-audience-title" title={t("Who it is for")}>
        <dl className="about-list">
          {audiences.map(({ title, text }) => (
            <div key={title}>
              <dt>
                <h3>{t(title)}</h3>
              </dt>
              <dd>{t(text)}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="about-scope-title" title={t("Current scope")}>
        <div className="about-scope">
          <div>
            <h3>{t("Implemented")}</h3>
            <ul>
              {implemented.map((item) => (
                <li key={item}>{t(item)}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>{t("Planned")}</h3>
            <ul>
              {planned.map((item) => (
                <li key={item}>{t(item)}</li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      <Section id="about-reading-title" title={t("How to read the result")}>
        <dl className="about-list">
          {principles.map(([title, text]) => (
            <div key={title}>
              <dt>
                <h3>{t(title)}</h3>
              </dt>
              <dd>{t(text)}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="about-project-title" title={t("Project")}>
        <div className="about-project">
          <div>
            <p className="about-text">
              {t(
                "Developed by {developer} as a thesis project at {university}.",
                {
                  developer: projectInfo.developer,
                  university: projectInfo.university,
                },
              )}{" "}
              {t("The related article is by {author}.", {
                author: projectInfo.articleAuthor,
              })}
            </p>
            <p className="about-text about-muted">
              {t("The code and its documented limits are open on GitHub.")}
            </p>
          </div>
          <nav className="about-contacts" aria-label={t("Project links")}>
            <ContactRow
              icon={FolderGit2Icon}
              label={t("Repository")}
              value={projectInfo.repositoryUrl.replace("https://", "")}
              href={projectInfo.repositoryUrl}
              external
            />
            <ContactRow
              icon={MailIcon}
              label={t("Developer")}
              value={projectInfo.email}
              href={`mailto:${projectInfo.email}`}
            />
            <ContactRow
              icon={MailIcon}
              label={t("Article author")}
              value={projectInfo.articleEmail}
              href={`mailto:${projectInfo.articleEmail}`}
            />
            <ContactRow
              icon={SendIcon}
              label="Telegram"
              value={`@${projectInfo.telegramUrl.split("/").pop()}`}
              href={projectInfo.telegramUrl}
              external
            />
          </nav>
        </div>
      </Section>
    </div>
  );
}
export default About;
