import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CheckIcon,
  ClockIcon,
  CodeXmlIcon,
  DatabaseIcon,
  FileSignatureIcon,
  FlagIcon,
  FolderGit2Icon,
  GraduationCapIcon,
  InfoIcon,
  ListChecksIcon,
  MailIcon,
  NetworkIcon,
  RouteIcon,
  ScanSearchIcon,
  SearchIcon,
  SendIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../i18n";
import { Deepo } from "../components/deepo/Deepo";
import { LiveGraph } from "../components/livegraph/LiveGraph";
import { useDecorationActive } from "../components/motion/useDecorationActive";
import { Outside, PublicPage } from "../components/public/PublicPage";
import { Sources } from "../components/public/Sources";
import { projectInfo, projectStack } from "../lib/projectInfo";
import { closeScene } from "./landing/demoData";
import { sceneLabels } from "./landing/labels";
import "./about.css";

const HOW = [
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

const AUDIENCES = [
  {
    icon: ScanSearchIcon,
    title: "Procurement reviewers",
    text: "See which suppliers are linked and what to look at more closely.",
  },
  {
    icon: RouteIcon,
    title: "Researchers",
    text: "Every link can be followed back to its source.",
  },
  {
    icon: GraduationCapIcon,
    title: "Students and learners",
    text: "A working example of graph analysis on procurement data.",
  },
] as const;

const READY = [
  "Company, person and procurement contract records with available source context.",
  "Interactive relationship graphs, evidence inspection, saved versions and personal layouts.",
  "Rule-based review priority and saved explanations with remaining checks.",
  "Stored State Revenue Committee (KGD) checks where available; missing and unavailable results remain explicit.",
  "The interface in Russian, Kazakh and English.",
];
const PLANS = [
  "Verified court, bankruptcy and restricted-participant integrations.",
  "Richer ownership history and procurement behaviour analysis when supporting records are available.",
  "Independent evaluation and the operational work needed for a future pilot.",
];

const READING = [
  {
    icon: DatabaseIcon,
    title: "Look at the source",
    text: "The date and completeness of data matter as much as the link itself.",
  },
  {
    icon: InfoIcon,
    title: "Mind the gaps",
    text: "“Not checked” does not mean “clean”. Similar names do not prove one person.",
  },
  {
    icon: FlagIcon,
    title: "The priority sets the order",
    text: "It suggests where to start. It is not a probability of a violation.",
  },
] as const;

/** Place in a row of things that come in one after another. */
const order = (index: number) => ({ "--i": index }) as CSSProperties;

/**
 * Marks sections as they come on screen, so their parts can enter, and tells
 * which one is being read. Without an observer everything is simply there.
 */
function useReading(ids: string[]) {
  const root = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(ids[0]);
  useEffect(() => {
    const page = root.current;
    if (!page || typeof IntersectionObserver === "undefined") return;
    page.dataset.live = "";
    const sections = [...page.querySelectorAll("section[id]")];
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          if (isIntersecting) {
            (target as HTMLElement).dataset.seen = "";
            seen.unobserve(target);
          }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    // The section that crosses a line in the upper part of the window.
    const read = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries)
          if (isIntersecting) setCurrent(target.id);
      },
      { rootMargin: "-28% 0px -71% 0px" },
    );
    for (const section of sections) {
      seen.observe(section);
      read.observe(section);
    }
    return () => {
      seen.disconnect();
      read.disconnect();
    };
  }, []);
  return { root, current };
}

const STEP_MS = 2600;

/** The four steps; while on screen the highlight walks through them. */
function Steps() {
  useI18n();
  const { ref, active } = useDecorationActive<HTMLOListElement>();
  const [step, setStep] = useState(0);
  const held = useRef(false);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (!held.current) setStep((now) => (now + 1) % HOW.length);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [active]);
  const hold = (index: number) => {
    held.current = true;
    setStep(index);
  };
  const release = () => {
    held.current = false;
  };
  return (
    <ol
      className="about-how"
      ref={ref}
      data-playing={active || undefined}
      onPointerLeave={release}
      onBlur={release}
    >
      {HOW.map(({ title, text, label, to, icon: Icon }, index) => (
        <li
          key={title}
          className="about-in"
          style={order(index)}
          data-now={(active && index === step) || undefined}
          onPointerEnter={() => hold(index)}
          onFocus={() => hold(index)}
        >
          <Link to={to}>
            <span className="about-icon">
              <Icon aria-hidden="true" />
            </span>
            <span>
              <h3>{t(title)}</h3>
              <span>{t(text)}</span>
            </span>
            <span className="about-go">
              {t(label)}
              <ArrowRightIcon aria-hidden="true" />
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"}>{title}</h2>
      <p>{note}</p>
      {children}
    </section>
  );
}

function Cards({
  items,
}: {
  items: readonly { icon: LucideIcon; title: string; text: string }[];
}) {
  return (
    <ul className="about-three">
      {items.map(({ icon: Icon, title, text }, index) => (
        <li key={title} className="about-in" style={order(index)}>
          <span className="about-icon">
            <Icon aria-hidden="true" />
          </span>
          <h3>{t(title)}</h3>
          <p>{t(text)}</p>
        </li>
      ))}
    </ul>
  );
}

function Author({
  initials,
  name,
  role,
  text,
  place,
  children,
}: {
  place: number;
  initials: string;
  name: string;
  role: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <article className="about-card about-in" style={order(place)}>
      <header>
        <span aria-hidden="true">{initials}</span>
        <div>
          <h3>{name}</h3>
          <p>{role}</p>
        </div>
      </header>
      <p>{text}</p>
      {children && <div className="about-links">{children}</div>}
    </article>
  );
}

function Content() {
  const { language } = useI18n();
  const contents: [string, string, LucideIcon][] = [
    ["authors", t("Authors"), UsersIcon],
    ["use", t("How to use IZ2"), SearchIcon],
    ["ready", t("What is ready"), ListChecksIcon],
    ["audience", t("Who it is for"), GraduationCapIcon],
    ["reading", t("How to read the result"), InfoIcon],
    ["data", t("Data sources"), DatabaseIcon],
    ["deepo", "Deepo", ScanSearchIcon],
    ["code", t("Code"), CodeXmlIcon],
  ];
  const { root, current } = useReading(contents.map(([id]) => id));
  const place = contents.findIndex(([id]) => id === current);
  const scene = useMemo(() => closeScene("medium", sceneLabels()), [language]);
  return (
    <div className="about" ref={root}>
      <header className="about-top">
        <div>
          <h1>{t("About")}</h1>
          <p>
            {t(
              "IZ2 is a thesis project about links between suppliers in Kazakhstan public procurement. It collects open records and keeps the source next to every fact.",
            )}
          </p>
        </div>
        <div className="about-graph">
          <LiveGraph scene={scene} tools={false} label={t("Example graph")} />
        </div>
      </header>
      <div className="about-body">
        <nav aria-label={t("On this page")} style={order(place)}>
          <span className="about-thumb" aria-hidden="true" />
          {contents.map(([id, name, Icon]) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={id === current ? "true" : undefined}
            >
              <Icon aria-hidden="true" />
              {name}
            </a>
          ))}
        </nav>
        <div className="about-sections">
          <Section
            id="authors"
            title={t("Authors")}
            note={projectInfo.university + ", 2026"}
          >
            <div className="about-two">
              <Author
                place={0}
                initials="BM"
                name={projectInfo.developer}
                role={t("Developer")}
                text={t(
                  "Data collection, the database, the graph of links, explanations and the website.",
                )}
              >
                <a href={`mailto:${projectInfo.email}`}>
                  <MailIcon aria-hidden="true" />
                  {projectInfo.email}
                </a>
                <Outside href={projectInfo.telegramUrl}>
                  <SendIcon aria-hidden="true" />@
                  {projectInfo.telegramUrl.split("/").pop()}
                </Outside>
                <Outside href={projectInfo.repositoryUrl}>
                  <FolderGit2Icon aria-hidden="true" />
                  GitHub
                </Outside>
              </Author>
              <Author
                place={1}
                initials="YA"
                name={projectInfo.articleAuthor}
                role={t("Article author")}
                text={t(
                  "The research article related to the project: literature and text.",
                )}
              />
            </div>
          </Section>
          <Section
            id="use"
            title={t("How to use IZ2")}
            note={t(
              "Browsing only reads saved results; signed-in users can also save their own graph views.",
            )}
          >
            <Steps />
          </Section>
          <Section
            id="ready"
            title={t("What is ready")}
            note={t("The project works as a prototype and keeps growing")}
          >
            <div className="about-two">
              <div className="about-card about-in">
                <h3>{t("Already works")}</h3>
                <ul className="about-list">
                  {READY.map((item, index) => (
                    <li key={item} style={order(index)}>
                      <CheckIcon aria-hidden="true" />
                      {t(item)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="about-card about-in" style={order(1)}>
                <h3>{t("In the plans")}</h3>
                <ul className="about-list is-planned">
                  {PLANS.map((item, index) => (
                    <li key={item} style={order(index)}>
                      <ClockIcon aria-hidden="true" />
                      {t(item)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Section>
          <Section
            id="audience"
            title={t("Who it is for")}
            note={t("Who can use IZ2")}
          >
            <Cards items={AUDIENCES} />
          </Section>
          <Section
            id="reading"
            title={t("How to read the result")}
            note={t("A link is a reason to check, not proof of a violation.")}
          >
            <Cards items={READING} />
          </Section>
          <Section
            id="data"
            title={t("Data sources")}
            note={t(
              "Open sources only. Every fact carries the date it was received.",
            )}
          >
            <div className="about-in">
              <Sources />
            </div>
          </Section>
          <Section
            id="deepo"
            title="Deepo"
            note={t("The helper who lives on the site")}
          >
            <div className="about-deepo about-in">
              <span>
                <Deepo labelled />
              </span>
              <p>
                {t(
                  "A robot detective. He shows where to start and says so when nothing is found. Leave the mouse alone for ten seconds and he falls asleep.",
                )}
              </p>
            </div>
          </Section>
          <Section
            id="code"
            title={t("Code")}
            note={t("The code and its documented limits are open on GitHub.")}
          >
            <div className="about-card about-code about-in">
              <p>{projectStack.join(" · ")}</p>
              <a
                className="ui-button"
                href={projectInfo.repositoryUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("Open GitHub")}
              </a>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

/** The project page inside the workspace. */
export function About() {
  return (
    <div className="ui about-inside">
      <Content />
    </div>
  );
}

/** The same page for guests, with the public header and footer. */
export function PublicAbout() {
  useI18n();
  return (
    <PublicPage title={t("About") + " · IZ2"}>
      <Content />
    </PublicPage>
  );
}

export default About;
