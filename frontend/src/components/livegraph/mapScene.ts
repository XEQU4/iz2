import type { NodeKind, Scene, SceneNode } from "./engine";

export interface MapGroup {
  id: string;
  name: string;
  /** Caption while the group is under the pointer. */
  detail?: string;
  companies: number;
  /** What links the companies, the main reason first. */
  evidence: NodeKind[];
  strong: boolean;
  priority: number;
}

/** A large group stays a readable flower; its caption tells the real number. */
const MOST_COMPANIES = 9;

/** Many groups at once: every shared fact with the companies around it. */
export function mapScene(groups: MapGroup[], key = "map"): Scene {
  const nodes: SceneNode[] = [];
  const edges: Scene["edges"] = [];
  groups.forEach(({ id, companies, evidence, strong }, i) => {
    evidence.forEach((kind, j) =>
      nodes.push({
        id: `${id}-hub${j}`,
        group: id,
        kind,
        hub: true,
        radius: j ? 9 : 12,
      }),
    );
    for (let c = 0; c < Math.min(companies, MOST_COMPANIES); c++) {
      const company = `${id}-company${c}`;
      nodes.push({
        id: company,
        group: id,
        kind: "company",
        radius: 8 + ((i * 5 + c * 3) % 5),
      });
      evidence.forEach((_, j) => {
        if (j === 0 || c < 2)
          edges.push({
            from: `${id}-hub${j}`,
            to: company,
            length: 40 + ((c * 7 + i * 3) % 14),
            kind: strong ? "strong" : "plain",
          });
      });
    }
  });
  return {
    key,
    view: "map",
    groups: groups.map(({ id, name, detail, strong, priority }) => ({
      id,
      name,
      detail,
      strong,
      priority,
    })),
    nodes,
    edges,
  };
}
