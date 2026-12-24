import { flushSync } from "react-dom";

type Kind = "fade" | "reveal";
type WithTransitions = Document & {
  startViewTransition?: (change: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

/**
 * Applies a change of the whole page (theme, palette, language) as a cross-fade
 * or as a circle that grows from `origin`. Without animations, or in a browser
 * without view transitions, the change is simply applied.
 */
export function withTransition(
  change: () => void,
  kind: Kind = "fade",
  origin?: Element,
) {
  const root = document.documentElement;
  const page = document as WithTransitions;
  if (
    root.dataset.motion !== "on" ||
    !page.startViewTransition ||
    document.hidden
  )
    return change();
  root.dataset.transition = kind;
  const transition = page.startViewTransition(() => flushSync(change));
  transition.ready
    .then(() => {
      if (kind !== "reveal") return;
      const box = origin?.getBoundingClientRect();
      const x = box ? box.left + box.width / 2 : innerWidth / 2;
      const y = box ? box.top + box.height / 2 : 0;
      const radius = Math.hypot(
        Math.max(x, innerWidth - x),
        Math.max(y, innerHeight - y),
      );
      root.animate(
        {
          clipPath: [
            `circle(0 at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 620,
          easing: "cubic-bezier(.4, 0, .2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    // Skipped by a newer transition: the change itself is already applied.
    .catch(() => {});
  void transition.finished.finally(() => delete root.dataset.transition);
}
