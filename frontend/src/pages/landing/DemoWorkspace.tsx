import { useMemo, useState, type ComponentType, type SVGProps } from "react";
import {
  Building2Icon,
  ChevronRightIcon,
  FileSignatureIcon,
  LayoutDashboardIcon,
  NetworkIcon,
  UsersIcon,
} from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { Deepo } from "../../components/deepo/Deepo";
import { LiveGraph } from "../../components/livegraph/LiveGraph";
import { Segmented } from "../../components/controls/Segmented";
import { formatCount } from "../../lib/utils";
import {
  closeScene,
  DEMO_COMPANIES,
  DEMO_GROUPS,
  demoMap,
  type DemoGroup,
} from "./demoData";
import { sceneLabels } from "./labels";
import "./demo.css";

type View = "overview" | "groups" | "companies" | "people" | "contracts";
const VIEWS: {
  id: View;
  name: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { id: "overview", name: "Overview", icon: LayoutDashboardIcon },
  { id: "groups", name: "Groups", icon: NetworkIcon },
  { id: "companies", name: "Companies", icon: Building2Icon },
  { id: "people", name: "People", icon: UsersIcon },
  { id: "contracts", name: "Contracts", icon: FileSignatureIcon },
];
const COUNTS = [
  { name: "Companies", value: 128, view: "companies" },
  { name: "Contracts", value: 346, view: "contracts" },
  { name: "Groups", value: DEMO_GROUPS.length, view: "groups" },
  { name: "People", value: 92, view: "people" },
] as const;
const FIRST = [...DEMO_GROUPS]
  .sort((a, b) => b.priority - a.priority)
  .slice(0, 5);

const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("");

function reason({ evidence }: DemoGroup) {
  if (evidence[0] !== "person") return t("Two shared contacts");
  if (evidence.length === 1) return t("Shared director");
  return evidence[1] === "phone"
    ? t("Shared director and phone")
    : t("Shared director and address");
}

function Overview({ open }: { open: (view: View) => void }) {
  const { language } = useI18n();
  const scene = useMemo(
    () =>
      demoMap((group) =>
        t("{name}, {score} of 100", {
          name: group.name,
          score: group.priority,
        }),
      ),
    // The captions follow the interface language.
    [language],
  );
  return (
    <>
      <h2>{t("Overview")}</h2>
      <div className="demo-counts">
        {COUNTS.map(({ name, value, view }) => (
          <button type="button" key={name} onClick={() => open(view)}>
            <span>{t(name)}</span>
            <strong>{formatCount(value)}</strong>
          </button>
        ))}
      </div>
      <div className="demo-split">
        <section className="demo-card">
          <header>
            <h3>{t("Map of links")}</h3>
            <p>{t("Click a group to open it")}</p>
          </header>
          <div className="demo-map">
            <LiveGraph
              scene={scene}
              label={t(
                "Map of relationship groups: companies and what links them",
              )}
              onPick={(pick) => pick && open("groups")}
            />
          </div>
        </section>
        <section className="demo-card">
          <header>
            <h3>{t("Where to start")}</h3>
            <p>{t("Groups with the highest priority")}</p>
          </header>
          <ul className="demo-list">
            {FIRST.map((group) => (
              <li key={group.id}>
                <button type="button" onClick={() => open("groups")}>
                  <span className="demo-initials" aria-hidden="true">
                    {initials(group.name)}
                  </span>
                  <span className="demo-list-main">
                    <strong>
                      {group.name} +{group.companies - 1}
                    </strong>
                    <span>{reason(group)}</span>
                  </span>
                  <span className="demo-score">
                    <strong>{group.priority}</strong> / 100
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function Group() {
  const { language } = useI18n();
  const scene = useMemo(
    () => closeScene("group", sceneLabels()),
    // The node captions follow the interface language.
    [language],
  );
  return (
    <>
      <div className="demo-title">
        <h2>{t("One director, three companies")}</h2>
        <span className="demo-badge demo-badge-strong">{t("Strong link")}</span>
      </div>
      <div className="demo-split demo-split-group">
        <section className="demo-card">
          <div className="demo-map">
            <LiveGraph
              scene={scene}
              label={t(
                "Graph of the group. The same facts are in the text beside it",
              )}
            />
          </div>
        </section>
        <div className="demo-stack">
          <section className="demo-card demo-pad">
            <header>
              <h3>{t("Review priority")}</h3>
              <span className="demo-score">
                <strong>15</strong> / 100
              </span>
            </header>
            <span className="demo-meter" aria-hidden="true">
              <span style={{ width: "15%" }} />
            </span>
            <p>
              {t(
                "Shared director: +15 points. The priority is not a probability of a violation.",
              )}
            </p>
          </section>
          <section className="demo-card demo-pad">
            <h3>{t("Why they are together")}</h3>
            <p>
              {t(
                "All three name the same director. An identifier confirms it is one person.",
              )}
            </p>
            <dl>
              <div>
                <dt>{t("Shared customer")}</dt>
                <dd>{t("Yes")}</dd>
              </div>
              <div>
                <dt>{t("Source")}</dt>
                <dd>{t("Procurement register")}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

function CompaniesTable({ open }: { open: (view: View) => void }) {
  const strength = { strong: t("Strong link"), medium: t("Medium link") };
  return (
    <>
      <h2>{t("Companies")}</h2>
      <div className="demo-card demo-table" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t("Company")}</th>
              <th scope="col">{t("Role")}</th>
              <th scope="col">{t("City")}</th>
              <th scope="col">{t("Contracts")}</th>
              <th scope="col">{t("Amount")}</th>
              <th scope="col">{t("Link")}</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_COMPANIES.map(
              ([name, role, city, contracts, amount, link]) => (
                <tr key={name}>
                  <td>
                    <span className="demo-company">
                      <span className="demo-initials" aria-hidden="true">
                        {initials(name)}
                      </span>
                      <strong>{name}</strong>
                    </span>
                  </td>
                  <td>{role === "supplier" ? t("Supplier") : t("Customer")}</td>
                  <td>{city}</td>
                  <td>{contracts}</td>
                  <td>{amount}</td>
                  <td>
                    {link ? (
                      <button
                        type="button"
                        className={`demo-badge demo-badge-${link}`}
                        onClick={() => open("groups")}
                      >
                        {strength[link]}
                      </button>
                    ) : (
                      t("None")
                    )}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Sections the demo does not reproduce: an invitation instead of a dead end. */
function Closed({ name, onSignUp }: { name: string; onSignUp: () => void }) {
  return (
    <div className="demo-closed">
      <span>
        <Deepo act="shrug" />
      </span>
      <h2>{t(name)}</h2>
      <p>{t("This section opens after you sign in.")}</p>
      <button type="button" className="ui-button" onClick={onSignUp}>
        {t("Create an account")}
      </button>
    </div>
  );
}

/** A working miniature of the workspace on invented data. */
export function DemoWorkspace({ onSignUp }: { onSignUp: () => void }) {
  useI18n();
  const [view, setView] = useState<View>("overview");
  const current = VIEWS.find(({ id }) => id === view)!;
  return (
    <div className="demo" role="group" aria-label={t("Example workspace")}>
      <div className="demo-side">
        <nav aria-label={t("Example sections")}>
          {VIEWS.map(({ id, name, icon: Icon }) => (
            <button
              type="button"
              key={id}
              aria-current={id === view ? "page" : undefined}
              onClick={() => setView(id)}
            >
              <Icon aria-hidden="true" />
              <span>{t(name)}</span>
              {id === "groups" && (
                <span className="demo-count">{DEMO_GROUPS.length}</span>
              )}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="demo-deepo"
          onClick={() => setView("groups")}
        >
          <span>
            <Deepo />
          </span>
          <span>
            <strong>Deepo</strong>
            {t("{count} groups to review", { count: DEMO_GROUPS.length })}
          </span>
        </button>
      </div>
      <div className="demo-main">
        <div className="demo-bar">
          <span>IZ2</span>
          <ChevronRightIcon aria-hidden="true" />
          <strong>{t(current.name)}</strong>
        </div>
        <div className="demo-tabs">
          <Segmented
            label={t("Example sections")}
            value={view}
            onChange={setView}
            options={VIEWS.slice(0, 3).map(({ id, name }) => ({
              value: id,
              label: t(name),
            }))}
          />
        </div>
        <div className="demo-view" key={view}>
          {view === "overview" && <Overview open={setView} />}
          {view === "groups" && <Group />}
          {view === "companies" && <CompaniesTable open={setView} />}
          {(view === "people" || view === "contracts") && (
            <Closed name={current.name} onSignUp={onSignUp} />
          )}
        </div>
      </div>
    </div>
  );
}
