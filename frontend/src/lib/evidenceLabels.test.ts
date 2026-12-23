import { describe, expect, it } from "vitest";
import {
  FileSignatureIcon,
  MapPinIcon,
  ShieldAlertIcon,
  DatabaseIcon,
} from "lucide-react";
import {
  edgeValueText,
  evidenceIcon,
  sourceLabel,
  strengthLabel,
} from "./evidenceLabels";
import { formatTextAmounts } from "./utils";
import { setLanguage } from "../i18n";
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

describe("masked contact values", () => {
  it("says the value is hidden instead of repeating the label", () => {
    expect(edgeValueText("phone", "Shared phone")).toBe("number hidden");
    expect(edgeValueText("email", "Shared email")).toBe("email hidden");
    expect(edgeValueText("address", "Almaty, Abai 1")).toBe("Almaty, Abai 1");
    setLanguage("ru");
    try {
      expect(edgeValueText("phone", "Shared phone")).toBe("номер скрыт");
    } finally {
      setLanguage("en");
    }
  });
});

describe("amounts in saved prose", () => {
  it("formats tenge amounts for display without touching other numbers", () => {
    const text = formatTextAmounts(
      "Contract 12/00 for 345100.00 тенге, 3 companies.",
    );
    expect(text).not.toContain("345100.00");
    expect(text).toMatch(/345[,\s\u00a0\u202f]100/);
    expect(text).toContain("12/00");
    expect(text).toContain("3 companies");
  });
});
