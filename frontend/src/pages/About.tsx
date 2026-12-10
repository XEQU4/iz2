import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BookOpenIcon,
  CircleCheckIcon,
  FileSignatureIcon,
  FileTextIcon,
  FolderGit2Icon,
  GraduationCapIcon,
  LinkIcon,
  MailIcon,
  MessageSquareTextIcon,
  NetworkIcon,
  RouteIcon,
  ScanSearchIcon,
  SearchIcon,
  SendIcon,
  Share2Icon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import type { ComponentType, CSSProperties, ReactNode } from "react";
import { TechHeading } from "../components/motion/TechHeading";
import { HERO_SLOT, useHeroStart } from "../components/motion/heroStart";
import { SectionReveal as Reveal } from "../components/motion/SectionReveal";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import { BorderGlow } from "../components/design/BorderGlow";
import { BorderGlowLink } from "../components/design/BorderGlowLink";
import { AuroraAtmosphere } from "../components/effects/AuroraAtmosphere";
import { BorderBeam } from "../components/effects/BorderBeam";
import { useMotionPreferences } from "../components/MotionPreferences";
import { projectInfo } from "../lib/projectInfo";
import "./Home.css";
import "./About.css";

const reviewSteps = [
  {
    title: "Find a participant",
    text: "Search by name or BIN and open the saved profile.",
    label: "Search companies",
    to: "/companies",
    icon: SearchIcon,
  },
  {
    title: "Check the context",
    text: "Review contracts, counterparties, source dates and coverage.",
    label: "Browse contracts",
    to: "/contracts",
    icon: FileSignatureIcon,
  },
  {
    title: "Follow the evidence",
    text: "Open a group, filter its links and inspect what supports each one.",
    label: "Explore groups",
    to: "/clusters",
    icon: NetworkIcon,
  },
  {
    title: "Read, then review",
    text: "Read the saved explanation, compare versions and keep your graph layout.",
    label: "Open saved analyses",
    to: "/clusters",
    icon: BookOpenIcon,
  },
] as const;

const audiences = [
  {
    icon: ScanSearchIcon,
    title: "Procurement reviewers",
    text: "A place to examine participant relationships and decide which records deserve a closer look.",
  },
  {
    icon: RouteIcon,
    title: "Researchers",
    text: "A way to trace a connection to its source, compare saved evidence and keep gaps in coverage visible.",
  },
  {
    icon: GraduationCapIcon,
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

/** Accent words per language: the accent must be part of the shown title. */
const ACCENTS = {
  en: {
    hero: "evidence",
    purpose: "context",
    audience: "careful",
    how: "facts",
    scope: "today",
    read: "in view",
    project: "examined",
  },
  ru: {
    hero: "основания",
    purpose: "Контекст",
    audience: "внимательной",
    how: "фактам",
    scope: "уже сейчас",
    read: "с фактами",
    project: "изучения",
  },
  kk: {
    hero: "Негіздерін",
    purpose: "контекст",
    audience: "Мұқият",
    how: "Фактілерге",
    scope: "Қазірдің өзінде",
    read: "Фактілермен",
    project: "Зерттеу",
  },
} as const;

function EvidenceFlow() {
  useI18n();
  const { ref, active } = useDecorationActive<HTMLDivElement>();
  const stages = [
    {
      label: "Source records",
      detail: "Companies and contracts",
      icon: FileTextIcon,
    },
    {
      label: "Relationship evidence",
      detail: "Identifiers, contacts and provenance",
      icon: LinkIcon,
    },
    {
      label: "Saved graph",
      detail: "Connections with an inspectable history",
      icon: Share2Icon,
    },
    {
      label: "Explanation",
      detail: "Findings, meaning and follow-up checks",
      icon: MessageSquareTextIcon,
    },
  ];
  return (
    <div ref={ref} className="about-evidence-flow" data-active={active}>
      <p className="about-flow-heading">{t("FROM RECORD TO REVIEW")}</p>
      <ol className="about-flow-stages">
        {stages.map(({ label, detail, icon: Icon }, index) => (
          <li key={label} style={{ "--flow-step": index } as CSSProperties}>
            <span className="about-flow-node" aria-hidden="true">
              <Icon />
            </span>
            <div>
              <strong>{t(label)}</strong>
              <span>{t(detail)}</span>
            </div>
            <span className="about-flow-index" aria-hidden="true">
              0{index + 1}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A numbered section in the Overview format: "02  PURPOSE", then the heading. */
function Section({
  index,
  label,
  id,
  heading,
  accent,
  enabled,
  className,
  children,
}: {
  index: string;
  label: string;
  id: string;
  heading: string;
  accent: string;
  enabled: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`ov-section about-section${className ? ` ${className}` : ""}`}
      aria-labelledby={id}
    >
      <div className="ov-label">
        <span className="ov-index">{index}</span>
        <span>{label}</span>
      </div>
      <div>
        <Reveal enabled={enabled}>
          <TechHeading
            as="h2"
            id={id}
            className="ov-heading"
            text={heading}
            accent={accent}
            enabled={enabled}
          />
        </Reveal>
        {children}
      </div>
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
      <ArrowUpRightIcon aria-hidden="true" className="about-contact-arrow" />
    </a>
  );
}

export function About() {
  const { language } = useI18n();
  const { enabled } = useMotionPreferences();
  // Phones: the hero letter effect starts after the first paint.
  const headingStart = useHeroStart(HERO_SLOT.heading);
  const accent = ACCENTS[language];
  return (
    <div className="ov about-page">
      <section className="ov-section ov-hero" aria-labelledby="about-title">
        <Reveal enabled={enabled} className="ov-label ov-hero-label">
          <span className="ov-index">01</span>
          <span>{t("About IZ2")}</span>
          <span className="ov-date">{t("Thesis prototype")}</span>
        </Reveal>
        <motion.div
          className="ov-hero-panel about-hero-panel"
          initial={enabled ? { opacity: 0, y: 18, scale: 0.985 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        >
          <AuroraAtmosphere enabled={enabled} />
          <div className="ov-hero-grid" aria-hidden="true" />
          <BorderBeam enabled={enabled} />
          <div className="ov-hero-copy">
            <Reveal enabled={enabled} delay={0.1}>
              <p className="ov-kicker">
                <span className="ov-kicker-line" aria-hidden="true" />
                {t("EVIDENCE · CONTEXT · REVIEW")}
              </p>
            </Reveal>
            <TechHeading
              as="h1"
              id="about-title"
              className="ov-display"
              text={[t("Understand the links."), t("Inspect the evidence.")]}
              accent={accent.hero}
              enabled={enabled}
              start={headingStart}
            />
            <Reveal enabled={enabled} delay={0.35}>
              <p className="ov-lede">
                {t(
                  "IZ2 brings saved company, contract and relationship records into one workspace for reviewing Kazakhstan public procurement.",
                )}
              </p>
            </Reveal>
            <Reveal enabled={enabled} delay={0.45} className="ov-actions">
              <Link className="ov-cta" to="/companies">
                {t("Find a company")} <ArrowRightIcon aria-hidden="true" />
              </Link>
              <Link className="ov-link" to="/clusters">
                {t("Explore groups")} <ArrowUpRightIcon aria-hidden="true" />
              </Link>
            </Reveal>
          </div>
          <div className="ov-hero-visual about-hero-visual">
            <EvidenceFlow />
          </div>
        </motion.div>
      </section>

      <Section
        index="02"
        label={t("Purpose")}
        id="about-purpose-title"
        heading={t("Give each connection its context.")}
        accent={accent.purpose}
        enabled={enabled}
      >
        <Reveal enabled={enabled} delay={0.1} className="about-purpose">
          <p className="about-lead">
            {t(
              "A company record tells part of the story. IZ2 links it with contracts, shared contacts and dated sources, and keeps that evidence next to the result.",
            )}
          </p>
          <p className="about-caution">
            {t(
              "Review priority orders follow-up work. It is not a probability of wrongdoing, and a relationship alone does not establish a violation.",
            )}
          </p>
        </Reveal>
      </Section>

      <Section
        index="03"
        label={t("Who it is for")}
        id="about-audience-title"
        heading={t("Built for careful review.")}
        accent={accent.audience}
        enabled={enabled}
      >
        <div className="about-grid about-grid--3">
          {audiences.map(({ title, text, icon: Icon }, index) => (
            <Reveal enabled={enabled} delay={0.06 * index} key={title}>
              <BorderGlow className="ov-card about-card">
                <span className="about-card-icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </BorderGlow>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section
        index="04"
        label={t("How to use IZ2")}
        id="about-how-title"
        heading={t("Start with a company. Follow the facts.")}
        accent={accent.how}
        enabled={enabled}
      >
        <ol className="about-grid about-grid--4">
          {reviewSteps.map(({ title, text, label, to, icon: Icon }, index) => (
            <li key={title}>
              <Reveal enabled={enabled} delay={0.06 * index}>
                <BorderGlowLink
                  to={to}
                  className="ov-card about-card about-step"
                >
                  <span className="about-step-top">
                    <span className="about-step-index">0{index + 1}</span>
                    <span className="about-card-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                  </span>
                  <h3>{t(title)}</h3>
                  <p>{t(text)}</p>
                  <span className="about-step-link">
                    {t(label)}
                    <ArrowRightIcon aria-hidden="true" />
                  </span>
                </BorderGlowLink>
              </Reveal>
            </li>
          ))}
        </ol>
        <p className="about-note">
          {t(
            "Browsing only reads saved results; signed-in users can also save their own graph views.",
          )}
        </p>
      </Section>

      <Section
        index="05"
        label={t("Current scope")}
        id="about-scope-title"
        heading={t("What you can explore today.")}
        accent={accent.scope}
        enabled={enabled}
      >
        <div className="about-grid about-grid--2">
          <Reveal enabled={enabled}>
            <BorderGlow className="ov-card about-card about-scope">
              <span className="about-scope-label">
                <CircleCheckIcon size={16} /> {t("IMPLEMENTED")}
              </span>
              <h3>{t("Saved evidence, connected")}</h3>
              <ul>
                {implemented.map((item) => (
                  <li key={item}>{t(item)}</li>
                ))}
              </ul>
            </BorderGlow>
          </Reveal>
          <Reveal enabled={enabled} delay={0.06}>
            <BorderGlow className="ov-card about-card about-scope about-scope--planned">
              <span className="about-scope-label">{t("PLANNED")}</span>
              <h3>{t("A broader verified history")}</h3>
              <ul>
                {planned.map((item) => (
                  <li key={item}>{t(item)}</li>
                ))}
              </ul>
            </BorderGlow>
          </Reveal>
        </div>
      </Section>

      <Section
        index="06"
        label={t("How to read the result")}
        id="about-read-title"
        heading={t("Keep the evidence in view.")}
        accent={accent.read}
        enabled={enabled}
      >
        <ol className="about-principles">
          {principles.map(([title, text], index) => (
            <li key={title}>
              <Reveal enabled={enabled} delay={0.06 * index}>
                <span className="about-step-index" aria-hidden="true">
                  0{index + 1}
                </span>
                <h3>{t(title)}</h3>
                <p>{t(text)}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        index="07"
        label={t("Project")}
        id="about-project-title"
        heading={t("Made to be examined.")}
        accent={accent.project}
        enabled={enabled}
        className="about-project"
      >
        <div className="about-project-grid">
          <Reveal enabled={enabled} delay={0.1}>
            <p className="about-lead">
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
            <p className="about-note">
              {t("The code and its documented limits are open on GitHub.")}
            </p>
          </Reveal>
          <Reveal enabled={enabled} delay={0.18}>
            <BorderGlow
              className="ov-card about-contacts"
              id="contacts"
              role="group"
              aria-label={t("Project links")}
            >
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
            </BorderGlow>
          </Reveal>
        </div>
      </Section>
    </div>
  );
}

export default About;
