import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { About } from "./pages/About";
import WorkspaceFooter from "./components/WorkspaceFooter";
import { Pagination } from "./components/ui";
import { LanguageSwitch, setLanguage } from "./i18n";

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
vi.mock("./components/effects/Particles", () => ({ default: () => null }));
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

it("changes shell titles and navigation without resetting the search or scrolling", async () => {
  render(
    <MemoryRouter initialEntries={["/profile"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText("Profile fixture");
  expect(document.title).toBe("Profile · IZ2");
  const search = screen.getByRole("textbox", { name: "Search companies" });
  fireEvent.change(search, { target: { value: "Исходное имя" } });
  vi.mocked(window.scrollTo).mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Switch to Russian" }));
  expect(document.title).toBe("Профиль · IZ2");
  expect(screen.getByRole("textbox", { name: "Поиск компаний" })).toHaveValue(
    "Исходное имя",
  );
  expect(window.scrollTo).not.toHaveBeenCalled();
  const nav = screen.getByRole("navigation", { name: "Основная навигация" });
  expect(within(nav).getByRole("link", { name: /Компании/ })).toHaveAttribute(
    "href",
    "/companies",
  );
  fireEvent.click(screen.getByRole("button", { name: "Открыть меню" }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  act(() => setLanguage("en"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(document.title).toBe("Profile · IZ2");
  expect(window.scrollTo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
});

it("opens the phone search from its icon, closes it with Escape and keeps settings in the menu", async () => {
  render(
    <MemoryRouter initialEntries={["/profile"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByText("Profile fixture");
  const header = document.querySelector("header.topbar")!;
  const toggle = screen.getByRole("button", { name: "Search companies" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveAttribute("aria-controls", "global-search");
  expect(header).not.toHaveClass("search-open");
  fireEvent.click(toggle);
  expect(header).toHaveClass("search-open");
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const input = screen.getByRole("textbox", { name: "Search companies" });
  await vi.waitFor(() => expect(input).toHaveFocus());
  fireEvent.keyDown(input, { key: "Escape" });
  expect(header).not.toHaveClass("search-open");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("button", { name: "Close search" }));
  expect(header).not.toHaveClass("search-open");

  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  const settings = within(screen.getByRole("dialog")).getByRole("group", {
    name: "Settings",
  });
  expect(
    within(settings).getByRole("button", { name: "Switch to Russian" }),
  ).toBeInTheDocument();
  // Reduced motion (mocked) keeps the animation switch off and disabled.
  const motion = within(settings).getByRole("switch", { name: "Animations" });
  expect(motion).toHaveAttribute("aria-checked", "false");
  expect(motion).toBeDisabled();
  fireEvent.click(
    within(settings).getByRole("button", { name: "Switch to Russian" }),
  );
  expect(
    within(screen.getByRole("dialog")).getByRole("group", {
      name: "Настройки",
    }),
  ).toBeInTheDocument();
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
  expect(
    screen.getByText("Идентификаторы, контакты и происхождение сведений"),
  ).toBeInTheDocument();
  // The section numbering follows the Overview format, without slashes.
  expect(screen.getByText("Назначение")).toBeInTheDocument();
  expect(screen.queryByText(/\d{2} \/ /)).toBeNull();
  const footer = screen.getByRole("contentinfo");
  for (const heading of ["Рабочая область", "Проект", "Контакты"])
    expect(
      within(footer).getByRole("heading", { name: heading }),
    ).toBeInTheDocument();
  expect(within(footer).getByText(/Yestay Arnuruly/)).toBeInTheDocument();
  expect(
    within(footer).getByRole("link", { name: "Estay-2020@bk.ru" }),
  ).toHaveAttribute("href", "mailto:Estay-2020@bk.ru");
  expect(
    within(footer).getByRole("link", { name: "Компании" }),
  ).toHaveAttribute("href", "/companies");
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
  // Each destination appears once (the logo is the brand, not a nav link).
  const hrefs = within(footer)
    .getAllByRole("link")
    .filter((link) => !link.classList.contains("iz2-footer__logo"))
    .map((link) => link.getAttribute("href"));
  expect(new Set(hrefs).size).toBe(hrefs.length);
  // The logo comes from the shared brand component.
  expect(footer.querySelector("img.brand-artwork")).not.toBeNull();
});

it("localizes shared pagination as a full phrase and keeps actions intact", () => {
  const onPage = vi.fn();
  render(
    <>
      <LanguageSwitch />
      <Pagination page={2} total={1200} onPage={onPage} />
    </>,
  );
  expect(screen.getByText("26–50 of 1,200")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Switch to Russian" }));
  expect(screen.getByText(/26–50 из 1[\s,]200/)).toBeInTheDocument();
  expect(screen.getByText("Страница 2 из 48")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Следующая страница" }));
  expect(onPage).toHaveBeenCalledWith(3);
});
