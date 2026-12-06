import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountCosmicScene } from "../../../../static/js/cosmic-scene.js";

describe("API docs star field", () => {
  let host: HTMLDivElement;
  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement("div");
    document.body.append(host);
  });
  afterEach(() => {
    host.remove();
    vi.useRealTimers();
  });

  it("draws a deterministic static field with no moon, events or timers", () => {
    const first = mountCosmicScene(host, { stars: true });
    const stars = [...host.querySelectorAll<HTMLElement>(".iz2-cosmos__star")];
    expect(stars).toHaveLength(120);
    expect(host.querySelector(".iz2-moon, .iz2-constellation")).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const layout = stars.map((star) => star.style.left + star.style.top);
    first.destroy();
    mountCosmicScene(host, { stars: true });
    expect(
      [...host.querySelectorAll<HTMLElement>(".iz2-cosmos__star")].map(
        (star) => star.style.left + star.style.top,
      ),
    ).toEqual(layout);
  });

  it("only toggles a data flag for motion and removes itself", () => {
    const scene = mountCosmicScene(host);
    const root = host.querySelector<HTMLElement>(".iz2-cosmos")!;
    scene.setActive(true);
    expect(root.dataset.active).toBe("true");
    scene.setActive(false);
    expect(root.dataset.active).toBe("false");
    expect(vi.getTimerCount()).toBe(0);
    scene.destroy();
    expect(host.children).toHaveLength(0);
  });
});
