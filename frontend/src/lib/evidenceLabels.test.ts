import { describe, expect, it } from "vitest";
import {
  FileSignatureIcon,
  MapPinIcon,
  ShieldAlertIcon,
  DatabaseIcon,
} from "lucide-react";
import { evidenceIcon, sourceLabel, strengthLabel } from "./evidenceLabels";
import type { SnapshotEvidence } from "./types";

const record = (extra: Partial<SnapshotEvidence>): SnapshotEvidence => ({
  id: "x",
  kind: "observation",
  graph_snapshot_id: 1,
  ...extra,
});

describe("saved evidence labels", () => {
  it("maps the saved confidence values to plain labels", () => {
    expect(strengthLabel("0.950")).toBe("Strong evidence");
    expect(strengthLabel("0.250")).toBe("Weak evidence");
    expect(strengthLabel("0.100")).toBe("Very weak evidence");
    expect(strengthLabel("")).toBeNull();
    expect(strengthLabel("n/a")).toBeNull();
  });

  it("names known sources and keeps unknown keys readable", () => {
    expect(sourceLabel("adata")).toBe("Adata · company profile");
    expect(sourceLabel("goszakup_rnu")).toBe(
      "Register of unscrupulous participants",
    );
    expect(sourceLabel("new_source_key")).toBe("new source key");
  });

  it("picks an icon by record type", () => {
    expect(evidenceIcon(record({ kind: "contract_record" }))).toBe(
      FileSignatureIcon,
    );
    expect(evidenceIcon(record({ source: "goszakup_rnu" }))).toBe(
      ShieldAlertIcon,
    );
    expect(
      evidenceIcon(
        record({
          kind: "graph_edge",
          graph_edge: { type: "address" } as SnapshotEvidence["graph_edge"],
        }),
      ),
    ).toBe(MapPinIcon);
    expect(evidenceIcon(record({ source: "unknown" }))).toBe(DatabaseIcon);
  });
});
