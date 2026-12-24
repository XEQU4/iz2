import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../../App";
import { AppearanceSettings } from "../../components/AppearanceSettings";
import { APPEARANCE_STORAGE_KEY, setAppearance } from "../../lib/appearance";
import { setLanguage } from "../../i18n";
import { closeScene, DEMO_GROUPS, demoMap } from "./demoData";

const visitor = vi.hoisted(() => ({
  session: {} as object | null,
  role: "anonymous",
}));
vi.mock("../../components/Session", () => ({
  useSession: () => ({
    session: visitor.session,
    user: { role: visitor.role, username: "reader" },
    loading: !visitor.session,
  }),
  LoginDialog: ({
    open,
    initialMode,
  }: {
    open: boolean;
    initialMode: string;
  }) => (open ? <div role="dialog">{initialMode}</div> : null),
}));
vi.mock("../Home", () => ({ default: () => <div>Overview fixture</div> }));

beforeEach(() => {
  localStorage.clear();
  visitor.session = {};
  visitor.role = "anonymous";
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  act(() => {
    setLanguage("en");
    setAppearance({ palette: "lime", theme: "system" });
  });
  vi.unstubAllGlobals();
});

const open = () =>
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  );
const heading = { level: 1, name: "Who is linked to whom" };

it("introduces IZ2 to guests and offers both account forms", async () => {
  open();
  await screen.findByRole("heading", heading);
  expect(
    screen.queryByRole("navigation", { name: "Main navigation" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("login");
  fireEvent.click(screen.getByRole("button", { name: "Start checking" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("register");
});

it("opens the workspace for a signed-in reader, also while the session loads", async () => {
  visitor.role = "reader";
  const first = open();
  expect(await screen.findByText("Overview fixture")).toBeInTheDocument();
  expect(screen.queryByRole("heading", heading)).toBeNull();
  first.unmount();
  visitor.session = null;
  visitor.role = "anonymous";
  open();
  expect(await screen.findByText("Overview fixture")).toBeInTheDocument();
});

it("moves through the demo and explains the sections it does not have", async () => {
  open();
  const demo = await screen.findByRole("group", { name: "Example workspace" });
  const nav = within(demo).getByRole("navigation");
  fireEvent.click(within(nav).getByRole("button", { name: /Groups/ }));
  expect(
    within(demo).getByRole("heading", {
      name: "One director, three companies",
    }),
  ).toBeInTheDocument();
  fireEvent.click(within(nav).getByRole("button", { name: "Companies" }));
  expect(within(demo).getByRole("table")).toBeInTheDocument();
  fireEvent.click(within(nav).getByRole("button", { name: "People" }));
  fireEvent.click(
    within(demo).getByRole("button", { name: "Create an account" }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent("register");
});

it("applies and stores the palette and the theme", () => {
  render(<AppearanceSettings />);
  const root = document.documentElement;
  expect(root.dataset).toMatchObject({ palette: "lime", theme: "light" });
  fireEvent.click(screen.getByRole("radio", { name: "Oxford blue" }));
  fireEvent.click(screen.getByRole("button", { name: "Dark" }));
  expect(root.dataset).toMatchObject({ palette: "oxford", theme: "dark" });
  expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY)!)).toEqual({
    palette: "oxford",
    theme: "dark",
    deepo: true,
  });
});

it("builds scenes whose edges and groups all exist", () => {
  const labels = {
    director: "d",
    address: "a",
    phone: "p",
    email: "e",
    customer: "c",
  };
  const scenes = [
    demoMap(({ name }) => name),
    ...(["strong", "medium", "weak", "group"] as const).map((example) =>
      closeScene(example, labels),
    ),
  ];
  for (const { nodes, edges, groups } of scenes) {
    const ids = new Set(nodes.map(({ id }) => id));
    expect(ids.size).toBe(nodes.length);
    const known = groups.map(({ id }) => id);
    expect(nodes.every(({ group }) => known.includes(group))).toBe(true);
    expect(edges.every(({ from, to }) => ids.has(from) && ids.has(to))).toBe(
      true,
    );
  }
  expect(scenes[0].groups).toHaveLength(DEMO_GROUPS.length);
});

it("keeps the introduction open to a signed-in reader", async () => {
  visitor.role = "reader";
  render(
    <MemoryRouter initialEntries={["/welcome"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", heading);
  expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  expect(screen.queryByText(/You need an account/)).toBeNull();
  expect(
    screen.getAllByRole("link", { name: "How it works" })[0],
  ).toHaveAttribute("href", "/welcome#how");
  fireEvent.click(screen.getByRole("button", { name: "Start checking" }));
  expect(await screen.findByText("Overview fixture")).toBeInTheDocument();
});

it("sends a guest from the reader's address to the usual one", async () => {
  render(
    <MemoryRouter initialEntries={["/welcome"]}>
      <App />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", heading);
  expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  expect(
    screen.getAllByRole("link", { name: "How it works" })[0],
  ).toHaveAttribute("href", "/#how");
});
