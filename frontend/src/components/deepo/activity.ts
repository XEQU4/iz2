/**
 * One set of window listeners shared by every Deepo on the page: where the
 * pointer is and when the visitor last did something. After NAP_SECONDS without
 * activity Deepo falls asleep.
 */
export const NAP_SECONDS = 10;

export const activity = {
  /** Seconds, on the performance.now() clock. */
  last: performance.now() / 1000,
  wokeAt: -9,
  pointer: null as { x: number; y: number; at: number } | null,
};

const seconds = () => performance.now() / 1000;
const wakeListeners = new Set<() => void>();

export const isIdle = (now = seconds()) => now - activity.last > NAP_SECONDS;

function touch() {
  const now = seconds();
  const woke = isIdle(now);
  activity.last = now;
  if (woke) {
    activity.wokeAt = now;
    wakeListeners.forEach((notify) => notify());
  }
}

function move(event: PointerEvent) {
  const { pointer } = activity;
  // Browsers repeat pointermove at rest when the page moves under the cursor.
  if (
    event.type === "pointermove" &&
    pointer?.x === event.clientX &&
    pointer.y === event.clientY
  )
    return;
  activity.pointer = { x: event.clientX, y: event.clientY, at: seconds() };
  touch();
}

const leave = () => {
  activity.pointer = null;
};
const OTHER = ["keydown", "wheel", "touchstart", "scroll"] as const;
const options = { passive: true, capture: true } as const;
let users = 0;

/** Starts (or shares) the listeners; the returned function releases them. */
export function watchActivity(onWake?: () => void): () => void {
  if (users++ === 0) {
    activity.last = seconds();
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerdown", move, options);
    OTHER.forEach((name) => window.addEventListener(name, touch, options));
    document.documentElement.addEventListener("pointerleave", leave);
  }
  if (onWake) wakeListeners.add(onWake);
  return () => {
    if (onWake) wakeListeners.delete(onWake);
    if (--users > 0) return;
    window.removeEventListener("pointermove", move, options);
    window.removeEventListener("pointerdown", move, options);
    OTHER.forEach((name) => window.removeEventListener(name, touch, options));
    document.documentElement.removeEventListener("pointerleave", leave);
  };
}
