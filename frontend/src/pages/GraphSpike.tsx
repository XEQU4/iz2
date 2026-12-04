import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useApi } from "../lib/api";
import type { GraphPayload, GraphResponse } from "../lib/types";
import { GraphExplorer } from "../components/GraphExplorer";
import { ForceGraphSpike } from "../components/spike/ForceGraphSpike";

/**
 * SPIKE page (spike branch only).
 *   /spike/graph/<group uuid>?engine=d3|force|both
 *   /spike/bench?n=500&engine=d3|force
 * The bench builds a synthetic graph and reports frames per second, so both
 * engines draw exactly the same nodes and edges.
 */

/** Deterministic synthetic group: companies sharing contacts and directors. */
export function syntheticGraph(size: number): GraphPayload {
  let state = 7;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const companies = Math.round(size * 0.6);
  const people = Math.round(size * 0.15);
  const contacts = size - companies - people;
  const types = ["address", "phone", "email"] as const;
  const nodes: GraphPayload["nodes"] = [];
  for (let i = 0; i < companies; i++)
    nodes.push({
      id: "company:" + i,
      kind: "company",
      name: "Synthetic company " + i,
      company_id: i,
    });
  for (let i = 0; i < people; i++)
    nodes.push({
      id: "person:" + i,
      kind: "person",
      name: "Synthetic person " + i,
      identity_verified: i % 3 === 0,
    });
  for (let i = 0; i < contacts; i++)
    nodes.push({
      id: "contact:" + i,
      kind: "contact",
      name: "Synthetic contact " + i,
      contact_type: types[i % 3],
    });
  const links: GraphPayload["links"] = [];
  const edge = (
    source: string,
    target: string,
    type: string,
    company: number,
  ) =>
    links.push({
      id: "e" + links.length,
      source,
      target,
      type,
      value: "",
      company_id: company,
      confidence: "verified",
      valid_from: null,
      valid_until: null,
      temporal_status: random() < 0.15 ? "ended" : "current",
      evidence: [],
      limitations: [],
    });
  for (let i = 0; i < companies; i++) {
    const c = Math.floor(random() * contacts);
    edge("company:" + i, "contact:" + c, types[c % 3], i);
    if (random() < 0.5) {
      const d = Math.floor(random() * contacts);
      edge("company:" + i, "contact:" + d, types[d % 3], i);
    }
    if (random() < 0.4)
      edge(
        "person:" + Math.floor(random() * people),
        "company:" + i,
        random() < 0.7 ? "director" : "owner",
        i,
      );
  }
  return { nodes, links };
}

function asResponse(graph: GraphPayload): GraphResponse {
  return {
    cluster: "00000000-0000-4000-8000-000000000500",
    version: 1,
    snapshot_id: 1,
    graph_hash: null,
    state: "active",
    historical: false,
    graph,
  } as GraphResponse;
}

/** Counts animation frames for `seconds` and publishes the result on window. */
function useFps(seconds = 6) {
  const [fps, setFps] = useState<number | null>(null);
  useEffect(() => {
    let frames = 0,
      handle = 0;
    const start = performance.now();
    const tick = () => {
      frames += 1;
      if (performance.now() - start < seconds * 1000)
        handle = requestAnimationFrame(tick);
      else {
        const value = (frames * 1000) / (performance.now() - start);
        setFps(value);
        (window as unknown as { __spikeFps?: number }).__spikeFps = value;
      }
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [seconds]);
  return fps;
}

export function GraphSpikeBench() {
  const [params] = useSearchParams();
  const size = Math.min(2000, Math.max(8, Number(params.get("n")) || 500));
  const engine = params.get("engine") === "d3" ? "d3" : "force";
  const graph = useMemo(() => syntheticGraph(size), [size]);
  const rendered = useRef(0);
  const fps = useFps();
  return (
    <div className="graph-spike-page">
      <h1>
        Spike bench · {engine} · {graph.nodes.length} nodes ·{" "}
        {graph.links.length} edges
      </h1>
      <p data-testid="fps">
        {fps === null ? "measuring…" : `${fps.toFixed(1)} frames/s`}
      </p>
      {engine === "d3" ? (
        <GraphExplorer graph={asResponse(graph)} />
      ) : (
        <ForceGraphSpike
          graph={graph}
          height={640}
          onFrame={() => (rendered.current += 1)}
        />
      )}
    </div>
  );
}

export default function GraphSpike() {
  const { uuid } = useParams();
  const [params] = useSearchParams();
  const engine = params.get("engine") ?? "both";
  const graph = useApi<GraphResponse>(`clusters/${uuid}/graph/`);
  if (!graph.data)
    return <p>{graph.error ? "Graph unavailable" : "Loading"}</p>;
  return (
    <div className="graph-spike-page">
      {engine !== "force" && (
        <section>
          <h2>D3 (current)</h2>
          <GraphExplorer graph={graph.data} />
        </section>
      )}
      {engine !== "d3" && (
        <section>
          <h2>react-force-graph-2d (spike)</h2>
          <ForceGraphSpike graph={graph.data.graph} />
        </section>
      )}
    </div>
  );
}
