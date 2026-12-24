import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRightIcon,
  MailIcon,
  MapPinIcon,
  SmartphoneIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { Deepo, type DeepoAct } from "../../components/deepo/Deepo";
import { isIdle, watchActivity } from "../../components/deepo/activity";
import { LiveGraph } from "../../components/livegraph/LiveGraph";
import { useMotionPreferences } from "../../components/MotionPreferences";
import { closeScene } from "./demoData";
import { DemoWorkspace } from "./DemoWorkspace";
import { sceneLabels } from "./labels";
import { Pipeline } from "./Pipeline";
import {
  PublicPage,
  useAccountDialog,
  useMember,
} from "../../components/public/PublicPage";
import { Sources } from "../../components/public/Sources";

const SIGNS: { name: string; icon: LucideIcon; act: DeepoAct }[] = [
  { name: "Director", icon: UserIcon, act: "left" },
  { name: "Address", icon: MapPinIcon, act: "upleft" },
  { name: "Phone", icon: SmartphoneIcon, act: "upright" },
  { name: "Mail", icon: MailIcon, act: "right" },
];
/** Deepo greets, then shows the four facts one by one, then rests. */
const ROUND = [-1, -1, 0, 1, 2, 3, -1, -1];

function HeroScene({ cheer }: { cheer: boolean }) {
  const { enabled } = useMotionPreferences();
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return setStep(0);
    const release = watchActivity(() => setStep(0));
    const timer = window.setInterval(() => {
      if (!document.hidden)
        setStep((now) => (isIdle() ? 0 : (now + 1) % ROUND.length));
    }, 2200);
    return () => {
      window.clearInterval(timer);
      release();
    };
  }, [enabled]);
  const shown = held ?? ROUND[step];
  return (
    <div className="lp-scene" onPointerLeave={() => setHeld(null)}>
      <svg
        className="lp-trail"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M14 47C8 28 14 14 28 13C42 4 60 4 73 13C88 14 93 28 87 47"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {SIGNS.map(({ name, icon: Icon }, i) => (
        <div
          key={name}
          className={`lp-sign lp-sign-${i}` + (i === shown ? " is-shown" : "")}
          onPointerEnter={() => setHeld(i)}
        >
          <span>
            <Icon aria-hidden="true" />
          </span>
          {t(name)}
        </div>
      ))}
      <div className="lp-scene-deepo">
        <Deepo act={cheer ? "found" : (SIGNS[shown]?.act ?? "auto")} labelled />
      </div>
    </div>
  );
}

const STRENGTHS = [
  {
    id: "strong",
    icons: [UserIcon],
    name: "Strong link",
    text: "One confirmed director. A matching name is not enough: an identifier is needed.",
    result:
      "The companies form a group with a graph, an explanation and a review priority.",
  },
  {
    id: "medium",
    icons: [MapPinIcon, SmartphoneIcon],
    name: "Medium link",
    text: "Two companies share at least two different contacts.",
    result:
      "Two different contacts match, so these companies form a group as well.",
  },
  {
    id: "weak",
    icons: [MailIcon],
    name: "Weak signal",
    text: "Only one contact matches: an address, a phone or an email.",
    result:
      "No group is created. The pair goes to a separate list of candidates, without a priority.",
  },
] as const;

function Strength() {
  const { language } = useI18n();
  const [index, setIndex] = useState(0);
  const { id, result } = STRENGTHS[index];
  const scene = useMemo(
    () => closeScene(id, sceneLabels()),
    // The node captions follow the interface language.
    [id, language],
  );
  return (
    <div className="lp-strength">
      <div
        className="lp-strength-choice"
        role="group"
        aria-label={t("Strength of a link")}
      >
        {STRENGTHS.map((strength, i) => (
          <button
            key={strength.id}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            <span className="lp-strength-name">
              <strong>{t(strength.name)}</strong>
              <span className="lp-strength-icons" aria-hidden="true">
                {strength.icons.map((Icon, j) => (
                  <Icon key={j} />
                ))}
              </span>
            </span>
            <span className="lp-strength-text">{t(strength.text)}</span>
          </button>
        ))}
      </div>
      <div className="lp-strength-graph">
        <div>
          <LiveGraph
            scene={scene}
            tools={false}
            label={t("Example graph. The text below says the same")}
          />
        </div>
        <p aria-live="polite">{t(result)}</p>
      </div>
    </div>
  );
}

function Inside() {
  const lines = [
    [t("Contract"), "12 000 000 ₸"],
    [t("Amendment {number}", { number: 1 }), "14 500 000 ₸"],
    [t("Amendment {number}", { number: 2 }), "13 800 000 ₸"],
    [t("Counted"), "13 800 000 ₸"],
  ];
  const history = [
    [t("Group created"), t("{day} December", { day: 3 })],
    [t("A company joined"), t("{day} December", { day: 11 })],
    [t("Two groups merged"), t("{day} December", { day: 19 })],
    [t("Now"), t("{day} December", { day: 24 })],
  ];
  return (
    <div className="lp-inside">
      <div>
        <h3>{t("A contract counts once")}</h3>
        <p>
          {t(
            "Amendments stay with their contract, and the total uses the latest amount.",
          )}
        </p>
        <p className="lp-amount">13 800 000 ₸</p>
        <dl className="lp-lines">
          {lines.map(([name, amount]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{amount}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <div>
          <h3>{t("An explanation with references")}</h3>
          <p>{t("Every sentence leads to the fact behind it.")}</p>
          <ul className="lp-explained">
            <li>
              {t("Three companies name the same director.")}
              <span>1</span>
            </li>
            <li>
              {t("The source does not publish the appointment date.")}
              <span>2</span>
            </li>
            <li>{t("To check: did he lead all three at the same time?")}</li>
          </ul>
        </div>
        <div>
          <h3>{t("The history of a group")}</h3>
          <p>
            {t("Old versions are never rewritten; any of them can be opened.")}
          </p>
          <ol className="lp-history">
            {history.map(([event, day]) => (
              <li key={event}>
                <span>{event}</span>
                <span>{day}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function Content() {
  useI18n();
  const open = useAccountDialog();
  const member = useMember();
  // Deepo is glad when the main button is under the pointer.
  const [cheer, setCheer] = useState(false);
  return (
    <>
      <section className="lp-hero" aria-labelledby="lp-title">
        <h1 id="lp-title">{t("Who is linked to whom")}</h1>
        <p>
          {t(
            "IZ2 finds suppliers in public procurement that share directors and contacts. Every link has a source and a date.",
          )}
        </p>
        <div className="lp-actions">
          <button
            type="button"
            className="ui-button is-large"
            onClick={() => open("register")}
            onPointerEnter={() => setCheer(true)}
            onPointerLeave={() => setCheer(false)}
          >
            {t("Start checking")}
            <ArrowRightIcon aria-hidden="true" />
          </button>
          <a href="#example" className="ui-button is-large is-quiet">
            {t("See an example")}
          </a>
        </div>
        <HeroScene cheer={cheer} />
      </section>
      <section className="lp-demo" aria-label={t("Example workspace")}>
        <DemoWorkspace onSignUp={() => open("register")} />
        <p>{t("A working example on invented data. Try it.")}</p>
      </section>

      <section
        id="example"
        className="lp-band is-raised"
        aria-labelledby="lp-example"
      >
        <h2 id="lp-example">{t("One match is not enough")}</h2>
        <p className="lp-lede">
          {t(
            "Office neighbours and clients of one accountant can share a phone. So IZ2 shows how strong a link is.",
          )}
        </p>
        <Strength />
      </section>

      <section className="lp-band" aria-labelledby="lp-inside">
        <h2 id="lp-inside">{t("What is inside")}</h2>
        <Inside />
      </section>

      <section id="how" className="lp-band is-raised" aria-labelledby="lp-how">
        <h2 id="lp-how">{t("From the register to a review")}</h2>
        <Pipeline />
      </section>

      <section className="lp-band is-dark" aria-labelledby="lp-human">
        <div>
          <h2 id="lp-human">{t("A person decides")}</h2>
          <p className="lp-lede">
            {t(
              "A link is a reason to check, not proof of a violation. If a source did not answer, IZ2 says so: not checked.",
            )}
          </p>
        </div>
        <span className="lp-human-deepo">
          <Deepo act="shrug" />
        </span>
      </section>

      <section id="sources" className="lp-band" aria-labelledby="lp-sources">
        <h2 id="lp-sources">{t("Where the data comes from")}</h2>
        <p className="lp-lede">
          {t("Open sources only. Every fact carries the date it was received.")}
        </p>
        <Sources />
      </section>

      <section className="lp-band is-raised lp-end" aria-labelledby="lp-end">
        <span className="lp-end-deepo">
          <Deepo />
        </span>
        <h2 id="lp-end">{t("Start with one company")}</h2>
        {!member && (
          <p className="lp-lede">
            {t(
              "You need an account to see the data. A username, an email and a password are enough.",
            )}
          </p>
        )}
        <div className="lp-actions">
          <button
            type="button"
            className="ui-button is-large"
            onClick={() => open("register")}
          >
            {member ? t("Go to overview") : t("Create an account")}
          </button>
          <Link to="/about" className="ui-button is-large is-outline">
            {t("About")}
          </Link>
        </div>
      </section>
    </>
  );
}

/** The introduction: "/" for guests, "/welcome" for signed-in readers. */
export default function Landing() {
  useI18n();
  return (
    <PublicPage title={"IZ2 · " + t("Who is linked to whom")}>
      <Content />
    </PublicPage>
  );
}
