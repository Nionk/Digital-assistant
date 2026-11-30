import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Спокойный архитектурный прогресс-бар в палитре «Травертин и Кортен» (без неонового шиммера).
 */
export function AiProgressBar({
  progressPercent = null,
  active = true,
  size = "md",
  className,
}: {
  progressPercent?: number | null;
  active?: boolean;
  size?: "thin" | "md";
  className?: string;
}) {
  const isDeterminate =
    progressPercent !== null && progressPercent !== undefined;
  const clamped = isDeterminate
    ? Math.max(0, Math.min(100, progressPercent))
    : 0;
  const visualWidth = isDeterminate
    ? active && clamped < 6
      ? 6
      : clamped
    : 100;

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-full",
        size === "thin" ? "h-[3px]" : "h-1.5",
        className
      )}
      style={{ backgroundColor: "var(--bg-well)" }}
    >
      {isDeterminate ? (
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: "var(--cta-bg)" }}
          initial={false}
          animate={{ width: `${visualWidth}%` }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        />
      ) : (
        active && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-2/5 rounded-full"
            style={{ backgroundColor: "var(--accent)" }}
            animate={{ x: ["-110%", "260%"] }}
            transition={{
              duration: 1.5,
              repeat: Infinity,
              ease: [0.4, 0, 0.2, 1],
            }}
          />
        )
      )}
    </div>
  );
}

/**
 * Плавная смена статусных фраз без декоративных звёздочек и курсива.
 */
export function AiStatusText({
  steps,
  active,
  intervalMs = 2600,
  className,
}: {
  steps: readonly string[];
  active: boolean;
  intervalMs?: number;
  className?: string;
}) {
  const [stepIndex, setStepIndex] = React.useState(0);

  React.useEffect(() => {
    if (!active || steps.length <= 1) {
      setStepIndex(0);
      return;
    }
    setStepIndex(0);
    const id = window.setInterval(() => {
      setStepIndex((prev) => (prev + 1) % steps.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [active, steps, intervalMs]);

  const currentText = steps[stepIndex] ?? steps[0] ?? "";

  return (
    <div className={cn("flex items-center gap-2 min-w-0", className)}>
      <span
        aria-hidden="true"
        className={cn(
          "inline-block h-[7px] w-[7px] shrink-0 rounded-full",
          active && "ex-pulse-dot"
        )}
        style={{ backgroundColor: "var(--accent)" }}
      />
      <div className="min-w-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.span
            key={currentText}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="block truncate text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            {currentText}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
}
