import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroNetwork } from "./HeroNetwork";
import { setLanguage } from "../../i18n";

afterEach(() => {
  cleanup();
  setLanguage("en");
  vi.restoreAllMocks();
});

describe("hero network illustration", () => {
  it("draws one static frame without an animation loop when motion is off", () => {
    const frame = vi.spyOn(window, "requestAnimationFrame");
    const { container } = render(<HeroNetwork enabled={false} />);
    const root = container.querySelector(".hero-network")!;
    expect(root).toHaveAttribute("aria-hidden", "true");
    expect(root).toHaveAttribute("data-active", "false");
    expect(frame).not.toHaveBeenCalled();
    const edges = container.querySelectorAll(".hero-network__edges line");
    expect(edges.length).toBeGreaterThan(20);
    // The static frame has real coordinates, not empty lines.
    edges.forEach((edge) => expect(edge.getAttribute("x1")).not.toBeNull());
    expect(
      container.querySelectorAll(".hero-network__links path[d^='M']"),
    ).toHaveLength(3);
  });

  it("aligns three translated record-type cards in one column", () => {
    setLanguage("ru");
    const { container } = render(<HeroNetwork enabled={false} />);
    const cards = [
      ...container.querySelectorAll<HTMLElement>(".hero-network__card"),
    ];
    expect(
      cards.map((card) => card.querySelector("strong")?.textContent),
    ).toEqual(["Компании", "Люди", "Контракты"]);
    expect(new Set(cards.map((card) => card.style.left)).size).toBe(1);
    expect(new Set(cards.map((card) => card.style.width)).size).toBe(1);
  });
});
