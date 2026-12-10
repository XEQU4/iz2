import { act, cleanup, render } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { setLanguage, type Language } from "../i18n";
import Home from "./Home";
import { About } from "./About";
import { Clusters } from "./Clusters";
import { Companies } from "./Companies";
import { Contracts } from "./Contracts";
import { People } from "./People";
import { ReviewCandidates } from "./ReviewCandidates";

vi.mock("../components/Session", async (original) => ({
  ...(await original<typeof import("../components/Session")>()),
  useSession: () => ({
    session: {},
    user: { role: "staff", username: "reader" },
    capabilities: { can_start_jobs: false, can_save_views: false },
  }),
}));
vi.mock("../components/MotionPreferences", async (original) => ({
  ...(await original<typeof import("../components/MotionPreferences")>()),
  useMotionPreferences: () => ({ enabled: false, reduced: true }),
}));
vi.mock("../lib/api", async (original) => ({
  ...(await original<typeof import("../lib/api")>()),
  useApi: () => ({
    data: null,
    loading: true,
    error: null,
    reload: vi.fn(),
  }),
}));

const PAGES: [string, ComponentType][] = [
  ["home", Home],
  ["about", About],
  ["groups", Clusters],
  ["companies", Companies],
  ["contracts", Contracts],
  ["people", People],
  ["candidates", ReviewCandidates],
];

/** Each display heading of a page, with the text shown in the accent colour. */
function accents(Page: ComponentType, language: Language) {
  act(() => setLanguage(language));
  const { container } = render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
  const result = [...container.querySelectorAll(".tech-heading")].map(
    (heading) => ({
      title: heading.getAttribute("aria-label") ?? "",
      accent: [...heading.querySelectorAll(".tech-heading__glyph--accent")]
        .map((glyph) => glyph.firstChild?.textContent ?? "")
        .join(""),
    }),
  );
  cleanup();
  return result;
}

afterEach(() => {
  act(() => setLanguage("en"));
  vi.unstubAllGlobals();
});

describe("Accent words in display headings", () => {
  it.each(PAGES)(
    "%s marks the same headings in English, Russian and Kazakh",
    (_, Page) => {
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          observe() {}
          unobserve() {}
          disconnect() {}
        },
      );
      const russian = accents(Page, "ru");
      expect(
        russian.filter((heading) => heading.accent).length,
      ).toBeGreaterThan(0);
      for (const language of ["en", "kk"] as const) {
        const other = accents(Page, language);
        expect(other).toHaveLength(russian.length);
        russian.forEach((heading, index) => {
          if (heading.accent)
            expect(
              other[index].accent,
              `${language}: ${other[index].title}`,
            ).not.toBe("");
        });
      }
    },
  );
  it("accents the meaning word of the Kazakh overview title", () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    expect(accents(Home, "kk")[0].accent).toBe("Контексті");
  });
});
