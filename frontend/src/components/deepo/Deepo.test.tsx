import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Deepo } from "./Deepo";
import { setAppearance } from "../../lib/appearance";

const motion = vi.hoisted(() => ({ enabled: false }));
vi.mock("../MotionPreferences", () => ({
  useMotionPreferences: () => ({ enabled: motion.enabled }),
}));

/** A canvas context that only counts the frames drawn on it. */
function countFrames() {
  const clearRect = vi.fn();
  const context = new Proxy({ clearRect } as Record<string, unknown>, {
    get: (target, key: string) => target[key] ?? (() => {}),
    set: () => true,
  });
  vi.stubGlobal("Path2D", class {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as never,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(
    100,
  );
  return clearRect;
}
afterEach(() => {
  motion.enabled = false;
  act(() => setAppearance({ palette: "lime" }));
  vi.unstubAllGlobals();
});

it("draws one still picture without animations and again for a new palette", () => {
  const frames = countFrames();
  const ticks = vi.spyOn(window, "requestAnimationFrame");
  render(<Deepo labelled />);
  expect(
    screen.getByRole("img", { name: "Deepo, the IZ2 robot detective" }),
  ).toBeInTheDocument();
  expect(frames).toHaveBeenCalledTimes(1);
  expect(ticks).not.toHaveBeenCalled();
  act(() => setAppearance({ palette: "oxford" }));
  expect(frames).toHaveBeenCalledTimes(2);
});

it("stops its clock when it leaves the page", () => {
  countFrames();
  motion.enabled = true;
  let seen = (_: unknown[]) => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: unknown[]) => void) {
        seen = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(7);
  const cancel = vi.spyOn(window, "cancelAnimationFrame");
  const { container, unmount } = render(<Deepo />);
  expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  seen([{ isIntersecting: true }]);
  unmount();
  expect(cancel).toHaveBeenLastCalledWith(7);
  expect(disconnect).toHaveBeenCalled();
});
