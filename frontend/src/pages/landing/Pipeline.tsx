import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Building2Icon,
  CalendarIcon,
  CheckIcon,
  FileTextIcon,
  SearchIcon,
  UserIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { Deepo } from "../../components/deepo/Deepo";
import { useDecorationActive } from "../../components/motion/useDecorationActive";
import "./pipeline.css";

const STEP_MS = 3400;

/** A register being read: a lens runs over the rows and marks one of them. */
const reading = (
  <div className="pl-register">
    {[82, 64, 74, 56].map((width, i) => (
      <span key={i}>
        <i style={{ width: width + "%" }} />
      </span>
    ))}
    <b>
      <SearchIcon />
    </b>
  </div>
);
/** A fact, then its source, then its date. */
const Saving = () => (
  <div className="pl-fact">
    <span>
      <UserIcon />
      <i />
    </span>
    <em>
      <FileTextIcon /> goszakup.gov.kz
    </em>
    <em>
      <CalendarIcon /> {t("{day} December", { day: 24 })}
    </em>
  </div>
);
/** Three companies find the person they share. */
const linking = (
  <div className="pl-group">
    <svg viewBox="0 0 200 130" preserveAspectRatio="none">
      <path d="M100 65 36 30" pathLength={1} />
      <path d="M100 65 164 34" pathLength={1} />
      <path d="M100 65 104 112" pathLength={1} />
    </svg>
    <b>
      <UserIcon />
    </b>
    {[0, 1, 2].map((i) => (
      <span key={i}>
        <Building2Icon />
      </span>
    ))}
  </div>
);

/**
 * The way from a register to a review as four small scenes. While the section
 * is on screen they play one after another; a pointer or a tap picks a scene.
 */
export function Pipeline() {
  useI18n();
  const { ref, active } = useDecorationActive<HTMLOListElement>();
  const [step, setStep] = useState(0);
  const held = useRef(false);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (!held.current) setStep((now) => (now + 1) % 4);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [active]);
  const steps: { name: string; text: string; scene: ReactNode }[] = [
    {
      name: t("Sources"),
      text: t("IZ2 reads open registers on a schedule, with pauses."),
      scene: reading,
    },
    {
      name: t("Facts"),
      text: t("Every fact is saved with its source and date."),
      scene: <Saving />,
    },
    {
      name: t("Groups"),
      text: t("Shared directors and contacts link companies."),
      scene: linking,
    },
    {
      name: t("Review"),
      text: t("A person looks at the links and decides."),
      scene: (
        <div className="pl-review">
          <Deepo act={step === 3 ? "found" : "search"} />
          <b>
            <CheckIcon />
          </b>
        </div>
      ),
    },
  ];
  return (
    <ol
      className="pl"
      ref={ref}
      data-playing={active}
      onPointerLeave={() => {
        held.current = false;
      }}
    >
      {steps.map(({ name, text, scene }, i) => (
        <li
          key={i}
          className={i === step ? "is-now" : i < step ? "is-done" : ""}
          onPointerEnter={(event) => {
            // A finger has no hover: the show goes on after a tap.
            held.current = event.pointerType === "mouse";
            setStep(i);
          }}
        >
          <div className="pl-scene" aria-hidden="true">
            {scene}
          </div>
          <span className="pl-line" aria-hidden="true">
            <i />
          </span>
          <h3>{name}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}
