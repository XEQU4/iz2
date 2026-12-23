import { InfoIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "../i18n";
import { useMotionPreferences } from "../components/MotionPreferences";
import { InfoTip } from "../components/design/DirectoryKit";
import { cx } from "../lib/utils";
import "./EntityProfile.css";

/**
 * One profile section: a heading with an optional count and ⓘ, then its
 * content. Sections rise into view once; with motion off they simply render.
 */
export function ProfileSection({
  id,
  title,
  count,
  tip,
  tipLabel,
  actions,
  label,
  children,
}: {
  id: string;
  title: ReactNode;
  count?: ReactNode;
  tip?: ReactNode;
  tipLabel?: string;
  actions?: ReactNode;
  /** Accessible region name when the title carries extra markup. */
  label?: string;
  children: ReactNode;
}) {
  const { enabled } = useMotionPreferences();
  const { t } = useI18n();
  const headingId = useId();
  const reveal = useReveal<HTMLElement>(enabled);
  return (
    <section
      ref={reveal}
      className="profile-section"
      id={id}
      aria-labelledby={label ? undefined : headingId}
      aria-label={label}
    >
      <header className="profile-section-head">
        <h2 id={headingId}>
          {title}
          {count !== undefined && (
            <span className="profile-count">{count}</span>
          )}
        </h2>
        {tip && (
          <InfoTip text={tip} label={tipLabel ?? t("About this section")} />
        )}
        {actions && <div className="profile-section-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

/**
 * Rise into view once. The element keeps no transform or filter afterwards,
 * so its tooltips are never trapped in a stacking context. Without motion,
 * or without IntersectionObserver, it simply renders.
 */
export function useReveal<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled || typeof IntersectionObserver === "undefined")
      return;
    const box = element.getBoundingClientRect();
    // Already on screen at load: no entrance, nothing hidden.
    if (box.top < window.innerHeight * 0.9) return;
    element.dataset.reveal = "pending";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        element.dataset.reveal = "shown";
        observer.disconnect();
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset.reveal;
    };
  }, [enabled]);
  return ref;
}

/** The one-line state used in place of an empty card. */
export function EmptyLine({ children }: { children: ReactNode }) {
  return <p className="profile-empty">{children}</p>;
}

/** Sticky in-page anchors, shown only when a page has more than three sections. */
export function SectionNav({
  label,
  sections,
}: {
  label: string;
  sections: { id: string; title: string }[];
}) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const ids = sections.map((section) => section.id).join(" ");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = ids.split(" ")[0] ?? "";
      for (const id of ids.split(" ")) {
        const element = document.getElementById(id);
        if (element && element.getBoundingClientRect().top <= 160) current = id;
      }
      // At the very bottom the last short section can never reach the bar.
      const end =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;
      setActive(end ? (ids.split(" ").at(-1) ?? current) : current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ids]);
  if (sections.length <= 3) return null;
  return (
    <nav className="profile-nav" aria-label={label}>
      {sections.map((section) => (
        <a
          key={section.id}
          href={`#${section.id}`}
          aria-current={active === section.id ? "true" : undefined}
          onClick={() => setActive(section.id)}
        >
          {section.title}
        </a>
      ))}
    </nav>
  );
}

/** The page's caveats as one short line; the longer notes sit behind ⓘ. */
export function ProfileNote({
  children,
  more,
  moreLabel,
}: {
  children: ReactNode;
  more: ReactNode;
  moreLabel: string;
}) {
  return (
    <p className="profile-note">
      <InfoIcon aria-hidden="true" />
      <span>{children}</span>
      <InfoTip text={more} label={moreLabel} />
    </p>
  );
}

/** One key figure: a label, a large value and an optional quiet line. */
export function KeyFigure({
  label,
  value,
  detail,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("profile-figure", className)}>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {detail && <small>{detail}</small>}
      </dd>
    </div>
  );
}
