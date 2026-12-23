import type { ReactNode } from "react";
import { motion } from "motion/react";

/**
 * A section part that rises and sharpens into view once. With motion off it
 * renders in place without an initial state.
 */
export function SectionReveal({
  enabled,
  delay = 0,
  className,
  children,
}: {
  enabled: boolean;
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={className}
      initial={enabled ? { opacity: 0, y: 24, filter: "blur(6px)" } : false}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
