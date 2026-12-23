/** Device checks shared by the sky and the hero animations. */

const PHONE_QUERY = "(max-width: 767px)";

/** Phone-width viewport. */
export function isPhoneViewport(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(PHONE_QUERY).matches
  );
}

/**
 * False on data saving or a device with less than 4 GB of memory or 4 cores:
 * such devices get the same visuals held still.
 */
export function deviceCanAnimate(): boolean {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return false;
  if ((nav.deviceMemory ?? 8) < 4) return false;
  return (nav.hardwareConcurrency ?? 8) >= 4;
}

/** requestIdleCallback with a timeout, or a timer where it is missing. */
export function whenIdle(callback: () => void, timeout: number): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(callback, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(callback, Math.min(timeout, 300));
  return () => window.clearTimeout(id);
}
