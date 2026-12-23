import { useEffect, useState } from "react";
import { deviceCanAnimate, isPhoneViewport, whenIdle } from "../../lib/device";

/**
 * Phones start the hero animations one after another once the page has been
 * painted, instead of all at once while it is still loading. Wider screens
 * start them at once, as before. Nothing is removed: until its turn each
 * animation shows the frame it shows before it scrolls into view (static
 * heading, still sphere, the count's starting number).
 */

/** Order of the hero animations on phones. */
export const HERO_SLOT = { heading: 0, sphere: 1, count: 2 } as const;

/** Gap between two hero animations starting on a phone. */
const STAGGER_MS = 450;

let painted: Promise<void> | null = null;

/** Resolves after the document has loaded and two frames have been painted. */
function afterFirstPaint(): Promise<void> {
  painted ??= new Promise((resolve) => {
    const frames = () =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    if (document.readyState === "complete") frames();
    else window.addEventListener("load", frames, { once: true });
  });
  return painted;
}

/**
 * Whether the hero animation in `slot` may start. On phones it waits for the
 * first paint, then `slot` × 450 ms, then an idle moment. With `stillOnWeak`,
 * a weak device (see deviceCanAnimate) also waits until the browser is idle,
 * however long that takes, before the animation starts.
 */
export function useHeroStart(
  slot: number,
  { stillOnWeak = false }: { stillOnWeak?: boolean } = {},
): boolean {
  const [phone] = useState(isPhoneViewport);
  const [ready, setReady] = useState(!phone);
  useEffect(() => {
    if (!phone) return;
    let cancelled = false;
    let timer: number | undefined;
    let cancelIdle: (() => void) | undefined;
    void afterFirstPaint().then(() => {
      if (cancelled) return;
      timer = window.setTimeout(() => {
        const weak = stillOnWeak && !deviceCanAnimate();
        // A weak device keeps the still frame until the browser is truly idle.
        cancelIdle = whenIdle(
          () => {
            if (!cancelled) setReady(true);
          },
          weak ? 10000 : 800,
        );
      }, slot * STAGGER_MS);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      cancelIdle?.();
    };
  }, [phone, slot, stillOnWeak]);
  return ready;
}
