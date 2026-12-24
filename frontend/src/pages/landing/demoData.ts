/**
 * Invented records for the introduction page. No name, number or link here
 * comes from a real source. Names stay as written in every interface language,
 * the way saved source names do.
 */
import type {
  EdgeKind,
  NodeKind,
  Scene,
  SceneNode,
} from "../../components/livegraph/engine";
import { mapScene } from "../../components/livegraph/mapScene";

type Evidence = "person" | "address" | "phone" | "email";

export interface DemoGroup {
  id: string;
  name: string;
  companies: number;
  evidence: [Evidence, ...Evidence[]];
  priority: number;
}

const group = (
  id: number,
  name: string,
  companies: number,
  evidence: DemoGroup["evidence"],
  priority: number,
): DemoGroup => ({ id: "demo-" + id, name, companies, evidence, priority });

export const DEMO_GROUPS: DemoGroup[] = [
  group(1, "Демо Строй", 3, ["person"], 15),
  group(2, "Демо Инжиниринг", 2, ["address", "phone"], 12),
  group(3, "Макет Сервис", 4, ["person", "address"], 27),
  group(4, "Образец Медиа", 2, ["phone", "email"], 10),
  group(5, "Тестовый Трейд", 2, ["person"], 15),
  group(6, "Условный Строй", 5, ["person", "phone"], 34),
  group(7, "Пример Сервис", 2, ["address", "email"], 10),
  group(8, "Образец Логистик", 2, ["person"], 15),
  group(9, "Макет Строй", 2, ["address", "phone"], 12),
  group(10, "Условный Трейд", 3, ["person"], 18),
  group(11, "Демо Системс", 2, ["phone", "email"], 10),
  group(12, "Пример Инжиниринг", 2, ["person", "address"], 22),
  group(13, "Тестовый Сервис", 2, ["address", "phone"], 12),
  group(14, "Условный Логистик", 2, ["person"], 15),
];

export const DEMO_COMPANIES = [
  ["Демо Строй", "supplier", "Астана", 1, "1 200 000 ₸", "strong"],
  ["Пример Инжиниринг", "supplier", "Шымкент", 8, "14 900 000 ₸", "strong"],
  ["Образец Сервис", "supplier", "Кызылорда", 15, "28 600 000 ₸", "strong"],
  ["Макет Логистик", "customer", "Алматы", 22, "42 300 000 ₸", "medium"],
  ["Условный Трейд", "supplier", "Караганда", 6, "56 000 000 ₸", "medium"],
  ["Тестовый Медиа", "supplier", "Астана", 13, "69 700 000 ₸", "medium"],
  ["Образец Принт", "supplier", "Алматы", 11, "21 800 000 ₸", null],
] as const;

/** All demo groups at once. `detail` words the caption of a hovered group. */
export const demoMap = (detail: (group: DemoGroup) => string): Scene =>
  mapScene(
    DEMO_GROUPS.map((group) => ({
      ...group,
      name:
        group.companies > 2
          ? `${group.name} +${group.companies - 1}`
          : group.name,
      detail: detail(group),
      strong: group.evidence[0] === "person",
    })),
  );

export type SceneLabels = Record<
  "director" | "address" | "phone" | "email" | "customer",
  string
>;

/** One example per strength of a link, plus the full group of the demo. */
export function closeScene(
  example: "strong" | "medium" | "weak" | "group",
  labels: SceneLabels,
): Scene {
  const nodes: SceneNode[] = [];
  const edges: Scene["edges"] = [];
  const add = (
    id: string,
    kind: NodeKind,
    label: string,
    home: [number, number],
    radius = 25,
  ) =>
    nodes.push({
      id,
      kind,
      label,
      home,
      radius,
      group: example,
      hub: !["company", "customer"].includes(kind),
    });
  const link = (from: string, to: string, length: number, kind: EdgeKind) =>
    edges.push({ from, to, length, kind });
  if (example === "weak") {
    add("a", "company", "Демо Трейд", [-150, 0]);
    add("b", "company", "Пример Принт", [150, 0]);
    add("hub", "email", labels.email, [0, 0], 22);
    link("hub", "a", 150, "weak");
    link("hub", "b", 150, "weak");
  } else if (example === "medium") {
    add("a", "company", "Демо Инжиниринг", [-150, 0]);
    add("b", "company", "ИП Пример", [150, 0]);
    add("hub", "address", labels.address, [0, -100], 23);
    add("second", "phone", labels.phone, [0, 100], 23);
    for (const hub of ["hub", "second"])
      for (const company of ["a", "b"]) link(hub, company, 135, "strong");
  } else {
    const full = example === "group";
    const homes: [number, number][] = [
      [-190, -90],
      [190, -70],
      [full ? 10 : 0, 165],
    ];
    const names = full
      ? ["Демо Строй", "Пример Инжиниринг", "Образец Сервис"]
      : ["Демо Строй", "Пример Логистик", "Образец Системс"];
    add(
      "hub",
      "person",
      full ? "Демо Персона 01" : labels.director,
      [0, 0],
      28,
    );
    names.forEach((name, i) => {
      add("abc"[i], "company", name, homes[i]);
      link("hub", "abc"[i], 150, "strong");
    });
    if (full) {
      add("customer", "customer", labels.customer, [0, -190], 19);
      link("a", "customer", 130, "plain");
      link("b", "customer", 130, "plain");
      [6, 9, 5].forEach((contracts, i) => {
        for (let c = 0; c < contracts; c++) {
          const id = `contract-${i}-${c}`;
          nodes.push({
            id,
            group: example,
            kind: "contract",
            home: homes[i],
            radius: 4 + ((c * 5 + i) % 4),
          });
          link("abc"[i], id, 52 + (c % 3) * 9, "leaf");
        }
      });
    }
  }
  return {
    key: example,
    view: "group",
    groups: [{ id: example, name: "", strong: example !== "weak" }],
    nodes,
    edges,
  };
}
