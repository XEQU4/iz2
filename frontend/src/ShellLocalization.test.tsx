import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { About } from "./pages/About";
import WorkspaceFooter from "./components/WorkspaceFooter";
import { Pagination } from "./components/ui";
import { setLanguage } from "./i18n";
import { LanguageMenu } from "./components/controls/LanguageMenu";
import { pickLanguage } from "./test/pickLanguage";

vi.mock("./components/Session", () => ({
  useSession: () => ({
    session: {},
    user: { role: "anonymous" },
    loading: false,
  }),
  LoginDialog: () => null,
}));
vi.mock("./components/MotionPreferences", () => ({
  useMotionPreferences: () => ({
    enabled: false,
    reduced: true,
    toggle: vi.fn(),
  }),
}));
vi.mock("./pages/Profile", () => ({
  default: () => <div>Profile fixture</div>,
}));

beforeEach(() => {
  act(() => setLanguage("en"));
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  act(() => setLanguage("en"));
  vi.unstubAllGlobals();
});

it("changes shell titles and navigation without closing the search or scrolling", async () => {
  render(
    <MemoryRouter initialEntries={["/profile"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText("Profile fixture");
  expect(document.title).toBe("Profile · IZ2");
  vi.mocked(window.scrollTo).mockClear();
  pickLanguage("Русский");
  expect(document.title).toBe("Профиль · IZ2");
  expect(window.scrollTo).not.toHaveBeenCalled();
  const nav = screen.getByRole("navigation", { name: "Основная навигация" });
  expect(within(nav).getByRole("link", { name: "Компании" })).toHaveAttribute(
    "href",
    "/companies",
  );
  // Staff pages are not offered to others.
  expect(within(nav).queryByRole("link", { name: "Кандидаты" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Открыть меню" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  act(() => setLanguage("en"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(document.title).toBe("Profile · IZ2");
  fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("opens the company search with Ctrl K on any keyboard layout and jumps to a section", async () => {
  render(
    <MemoryRouter initialEntries={["/profile"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText("Profile fixture");
  // "л" is the K key of a Russian layout.
  fireEvent.keyDown(document, { key: "л", code: "KeyK", ctrlKey: true });
  const field = screen.getByRole("combobox", { name: "Search companies" });
  expect(field).toHaveFocus();
  fireEvent.change(field, { target: { value: "about" } });
  const options = screen.getAllByRole("option");
  expect(options.map((option) => option.textContent)).toEqual([
    "All results for “about”",
    "About",
  ]);
  fireEvent.keyDown(field, { key: "ArrowDown" });
  expect(options[1]).toHaveAttribute("aria-selected", "true");
  expect(field).toHaveAttribute("aria-activedescendant", options[1].id);
  fireEvent.click(options[1]);
  expect(
    screen.queryByRole("combobox", { name: "Search companies" }),
  ).toBeNull();
  expect(
    await screen.findByRole("heading", { level: 1, name: "About" }),
  ).toBeInTheDocument();
});

it("folds the menu and remembers it", async () => {
  const open = () =>
    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <App />
      </MemoryRouter>,
    );
  const first = open();
  fireEvent.click(screen.getByRole("button", { name: "Fold the menu" }));
  first.unmount();
  open();
  const unfold = screen.getByRole("button", { name: "Unfold the menu" });
  expect(unfold).toHaveAttribute("aria-expanded", "false");
  // Folded links keep their names for assistive technology.
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  expect(
    within(nav).getByRole("link", { name: "Companies" }),
  ).toBeInTheDocument();
  fireEvent.click(unfold);
});

it("translates About arrays and footer navigation while preserving authors and contacts", () => {
  act(() => setLanguage("ru"));
  render(
    <MemoryRouter initialEntries={["/about"]}>
      <About />
      <WorkspaceFooter />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole("heading", { name: "Найдите участника" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Специалисты по проверке закупок" }),
  ).toBeInTheDocument();
  // The authors keep their own spelling in every language.
  expect(
    screen.getByRole("heading", { name: "Barakhat Mukhtar Batyruly" }),
  ).toBeInTheDocument();
  // The article author is on About.
  expect(screen.getByText(/Yestay Arnuruly/)).toBeInTheDocument();
  const footer = screen.getByRole("contentinfo");
  expect(
    within(footer).getByRole("link", { name: "Документация API" }),
  ).toHaveAttribute("href", "/api/v1/docs/");
  // The removed heavy contact card and "Meet the project" do not return.
  expect(within(footer).queryByText("Связаться")).toBeNull();
});

it("keeps project contacts and notices reachable from the shared footer", () => {
  render(
    <MemoryRouter initialEntries={["/companies"]}>
      <WorkspaceFooter />
    </MemoryRouter>,
  );
  const footer = screen.getByRole("contentinfo");
  expect(
    within(footer).getByRole("link", { name: "API documentation" }),
  ).toHaveAttribute("href", "/api/v1/docs/");
  expect(
    within(footer).getByRole("link", { name: "Component credits" }),
  ).toHaveAttribute("href", "/static/frontend/third-party-notices.txt");
  expect(within(footer).getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/XEQU4/iz2",
  );
  expect(within(footer).getByRole("link", { name: "@xequ4w" })).toHaveAttribute(
    "href",
    "https://t.me/xequ4w",
  );
  // Each destination appears once.
  const hrefs = within(footer)
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));
  expect(new Set(hrefs).size).toBe(hrefs.length);
});

it("localizes shared pagination as a full phrase and keeps actions intact", () => {
  const onPage = vi.fn();
  render(
    <>
      <LanguageMenu />
      <Pagination page={2} total={1200} onPage={onPage} />
    </>,
  );
  expect(screen.getByText("26–50 of 1,200")).toBeInTheDocument();
  pickLanguage("Русский");
  expect(screen.getByText(/26–50 из 1[\s,]200/)).toBeInTheDocument();
  expect(screen.getByText("Страница 2 из 48")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Следующая страница" }));
  expect(onPage).toHaveBeenCalledWith(3);
});
