import { useEffect, useRef } from "react";

/**
 * The fallback star field (phones, weak devices, no WebGL) drawn on one canvas
 * instead of 400 DOM stars with a CSS animation each. It reproduces the CSS
 * field exactly: the same positions, sizes, colours, 4 px glow and opacity, and
 * every third star twinkles with the same keyframes, period, phase and
 * ease-in-out timing. Phones show every other star, as the CSS did.
 *
 * Still stars are drawn once per size change; the twinkling ones are redrawn in
 * their own small boxes at most 20 times a second, and not at all while the
 * field is paused (hidden tab, motion off).
 */

export interface StarPoint {
  x: number;
  y: number;
  size: number;
  color: string;
  /** --particle-opacity of the CSS field. */
  opacity: number;
  /** Twinkle period and phase offset in seconds (CSS duration and -delay). */
  period: number;
  offset: number;
}

const GLOW_BLUR = 4;
const GLOW_COLOR = "rgba(184, 184, 184, 0.271)"; // #b8b8b845
const PAD = GLOW_BLUR * 2 + 1;
const FRAME_MS = 50;
const PHONE_QUERY = "(max-width: 767px)";

/** CSS ease-in-out: cubic-bezier(0.42, 0, 0.58, 1). */
export function easeInOut(progress: number): number {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  const curve = (t: number, a: number, b: number) =>
    3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  // Solve x(t) = progress by bisection; x is monotonic on [0, 1].
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (curve(middle, 0.42, 0.58) < progress) low = middle;
    else high = middle;
  }
  return curve((low + high) / 2, 0, 1);
}

/**
 * Opacity of a twinkling star `seconds` after the field started, matching
 * `iz2-particle-twinkle`: 14% of its opacity at 0% and 100%, full at 50%.
 */
export function twinkleOpacity(star: StarPoint, seconds: number): number {
  const low = star.opacity * 0.14;
  const high = star.opacity;
  const cycle = ((((seconds + star.offset) / star.period) % 1) + 1) % 1;
  return cycle < 0.5
    ? low + (high - low) * easeInOut(cycle / 0.5)
    : high + (low - high) * easeInOut((cycle - 0.5) / 0.5);
}

/** Every third star twinkles (CSS :nth-child(3n)). */
export const twinkles = (index: number) => (index + 1) % 3 === 0;
/** Phones hide every second star (CSS :nth-child(2n)). */
export const shownOn = (index: number, phone: boolean) =>
  !phone || (index + 1) % 2 !== 0;

interface Sprite {
  image: HTMLCanvasElement;
  /** Device-pixel box the sprite covers on the field. */
  left: number;
  top: number;
}

/** A star and its glow pre-rendered at its exact sub-pixel position. */
function sprite(
  star: StarPoint,
  width: number,
  height: number,
  dpr: number,
): Sprite | null {
  // The browser snaps a small box to whole device pixels; so does the star.
  const x = ((star.x + 1) / 2) * width * dpr;
  const y = ((1 - star.y) / 2) * height * dpr;
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const w = Math.max(Math.round(x + star.size * dpr) - x0, 1);
  const h = Math.max(Math.round(y + star.size * dpr) - y0, 1);
  const pad = Math.ceil(PAD * dpr);
  const left = x0 - pad;
  const top = y0 - pad;
  const side = Math.max(w, h) + pad * 2;
  const image = document.createElement("canvas");
  image.width = side;
  image.height = side;
  const context = image.getContext("2d");
  if (!context) return null;
  context.fillStyle = star.color;
  context.shadowColor = GLOW_COLOR;
  context.shadowBlur = GLOW_BLUR * dpr;
  context.beginPath();
  context.ellipse(pad + w / 2, pad + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  context.fill();
  return { image, left, top };
}

export function StarCanvas({
  stars,
  active,
  still,
}: {
  stars: readonly StarPoint[];
  /** Twinkling runs only while true; false holds the current frame. */
  active: boolean;
  /** Motion off or reduced: twinkling stars rest at their still opacity. */
  still: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ active, still });
  const restart = useRef<() => void>(() => {});
  useEffect(() => {
    state.current = { active, still };
    restart.current();
  }, [active, still]);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    let sprites: (Sprite | null)[] = [];
    let twinkling: number[] = [];
    let elapsed = 0;
    let previous: number | null = null;
    let frame: number | null = null;
    let lastDraw = -Infinity;
    const phone = window.matchMedia?.(PHONE_QUERY);

    const drawTwinkles = (seconds: number) => {
      for (const index of twinkling) {
        const box = sprites[index];
        if (box)
          context.clearRect(
            box.left,
            box.top,
            box.image.width,
            box.image.height,
          );
      }
      for (const index of twinkling) {
        const box = sprites[index];
        if (!box) continue;
        context.globalAlpha = state.current.still
          ? stars[index].opacity * 0.6
          : twinkleOpacity(stars[index], seconds);
        context.drawImage(box.image, box.left, box.top);
      }
      context.globalAlpha = 1;
    };

    const layout = () => {
      const width = Math.max(element.clientWidth || window.innerWidth, 1);
      const height = Math.max(element.clientHeight || window.innerHeight, 1);
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      element.width = Math.round(width * dpr);
      element.height = Math.round(height * dpr);
      const narrow = phone?.matches ?? false;
      sprites = stars.map((star, index) =>
        shownOn(index, narrow) ? sprite(star, width, height, dpr) : null,
      );
      twinkling = stars.flatMap((_, index) =>
        sprites[index] && twinkles(index) ? [index] : [],
      );
      context.clearRect(0, 0, element.width, element.height);
      sprites.forEach((box, index) => {
        if (!box || twinkles(index)) return;
        context.globalAlpha = stars[index].opacity * 0.6;
        context.drawImage(box.image, box.left, box.top);
      });
      context.globalAlpha = 1;
      drawTwinkles(elapsed / 1000);
    };

    const tick = (time: number) => {
      frame = null;
      if (!state.current.active || state.current.still) return;
      if (previous !== null) elapsed += Math.min(time - previous, 100);
      previous = time;
      if (time - lastDraw >= FRAME_MS) {
        lastDraw = time;
        drawTwinkles(elapsed / 1000);
      }
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      previous = null;
      if (state.current.active && !state.current.still)
        frame = requestAnimationFrame(tick);
    };
    // A pause keeps the frame; motion switched off or on redraws the rest state.
    restart.current = () => {
      drawTwinkles(elapsed / 1000);
      start();
    };

    layout();
    start();
    window.addEventListener("resize", layout, { passive: true });
    phone?.addEventListener?.("change", layout);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      restart.current = () => {};
      window.removeEventListener("resize", layout);
      phone?.removeEventListener?.("change", layout);
    };
  }, [stars]);

  return (
    <canvas
      ref={canvas}
      className="iz2-particles-fallback"
      aria-hidden="true"
    />
  );
}
