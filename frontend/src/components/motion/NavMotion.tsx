// Animated navigation surfaces, loaded after the page is idle and only when
// motion is on. Until then the shell draws the same surfaces without motion
// (StaticActiveSurface / StaticFocusFrame), so the look at rest is identical.
import { motion } from "motion/react";
import { useMotionPreferences } from "../MotionPreferences";
export { FocusFrame } from "./FocusFrame";

export function ActiveSurface({ layoutId }: { layoutId: string }) {
  const { enabled } = useMotionPreferences();
  return (
    <motion.span
      className="nav-active-surface"
      layoutId={layoutId}
      transition={{ duration: enabled ? 0.28 : 0, ease: "easeOut" }}
      aria-hidden="true"
    />
  );
}
