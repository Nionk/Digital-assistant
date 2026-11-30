import * as React from "react";
import { cn } from "@/lib/utils";

export type StatusDotTone =
  | "success"
  | "warning"
  | "danger"
  | "neutral"
  | "accent";

const TONE_COLOR: Record<StatusDotTone, string> = {
  success: "var(--dot-success)",
  warning: "var(--dot-warning)",
  danger: "var(--dot-danger)",
  neutral: "var(--dot-neutral)",
  accent: "var(--accent)",
};

interface StatusDotProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: StatusDotTone;
  size?: "sm" | "md";
  pulse?: boolean;
}

/**
 * Минеральная статусная точка (6px / 7px) без «нейросетевых» пастельных пилюль.
 */
export function StatusDot({
  tone = "neutral",
  size = "md",
  pulse = false,
  className,
  style,
  ...props
}: StatusDotProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block shrink-0 rounded-full",
        size === "sm" ? "h-[6px] w-[6px]" : "h-[7px] w-[7px]",
        pulse && "ex-pulse-dot",
        className
      )}
      style={{ backgroundColor: TONE_COLOR[tone], ...style }}
      {...props}
    />
  );
}
