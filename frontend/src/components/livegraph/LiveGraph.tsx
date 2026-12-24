import { useEffect, useRef, useState } from "react";
import { MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react";
import { translate as t, useI18n } from "../../i18n";
import { useAppearance } from "../../lib/appearance";
import { deviceCanAnimate } from "../../lib/device";
import { useMotionPreferences } from "../MotionPreferences";
import { GraphEngine, type Pick, type Scene } from "./engine";
import "./LiveGraph.css";

/**
 * A graph that moves, reacts to the pointer and can be dragged. The same facts
 * must also be on the page as text: a canvas is a picture to a screen reader.
 */
export function LiveGraph({
  scene,
  label,
  tools = true,
  onPick,
}: {
  scene: Scene;
  label: string;
  tools?: boolean;
  onPick?: (pick: Pick | null) => void;
}) {
  useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<GraphEngine | null>(null);
  const { enabled } = useMotionPreferences();
  const { palette, resolved } = useAppearance();
  const animated = enabled && deviceCanAnimate();

  useEffect(() => {
    if (!canvas.current) return;
    const created = new GraphEngine(canvas.current, animated);
    setEngine(created);
    return () => created.destroy();
  }, [animated]);
  useEffect(() => engine?.setScene(scene), [engine, scene]);
  useEffect(() => engine?.recolour(), [engine, palette, resolved]);
  useEffect(() => {
    if (engine) engine.onPick = onPick ?? null;
  }, [engine, onPick]);

  return (
    <div className="live-graph">
      <canvas ref={canvas} role="img" aria-label={label} />
      {tools && (
        <div className="live-graph-tools">
          <button
            type="button"
            aria-label={t("Zoom in")}
            onClick={() => engine?.zoomBy(1.3)}
          >
            <PlusIcon aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t("Zoom out")}
            onClick={() => engine?.zoomBy(1 / 1.3)}
          >
            <MinusIcon aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={t("Show all")}
            onClick={() => engine?.fit()}
          >
            <MaximizeIcon aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
