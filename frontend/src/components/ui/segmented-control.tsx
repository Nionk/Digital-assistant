import * as React from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
  hideLabelOnMobile?: boolean;
  title?: string;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  layoutId?: string;
  fullWidth?: boolean;
  size?: "sm" | "md";
  ariaLabel?: string;
  className?: string;
}

interface PillMetrics {
  left: number;
  width: number;
  ready: boolean;
  animate: boolean;
}

/**
 * Архитектурный сегмент-контрол на Уровне 2 (--bg-well) с плавным бегунком Уровня 1 (--bg-surface).
 * Использует чистый CSS translate3d по offsetLeft/offsetWidth (без Framer Motion layoutId),
 * поэтому гарантированно не блокирует закрытие/размонтирование родительских AnimatePresence-модалок.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  fullWidth = false,
  size = "sm",
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  const trackRef = React.useRef<HTMLDivElement>(null);
  const buttonRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const hasMeasuredRef = React.useRef(false);

  const [pill, setPill] = React.useState<PillMetrics>({
    left: 0,
    width: 0,
    ready: false,
    animate: false,
  });

  const optionsSignature = options
    .map((o) => `${o.value}:${o.label}:${o.badge ?? ""}`)
    .join("|");

  const measurePill = React.useCallback(
    (allowAnimation: boolean) => {
      const btn = buttonRefs.current[value];
      if (!btn || btn.offsetWidth === 0) {
        return;
      }
      const nextLeft = btn.offsetLeft;
      const nextWidth = btn.offsetWidth;
      const shouldAnimate = allowAnimation && hasMeasuredRef.current;
      hasMeasuredRef.current = true;
      setPill((prev) => {
        if (
          prev.ready &&
          prev.left === nextLeft &&
          prev.width === nextWidth &&
          prev.animate === shouldAnimate
        ) {
          return prev;
        }
        return {
          left: nextLeft,
          width: nextWidth,
          ready: true,
          animate: shouldAnimate,
        };
      });
    },
    [value]
  );

  React.useLayoutEffect(() => {
    measurePill(true);
  }, [measurePill, optionsSignature]);

  React.useEffect(() => {
    const trackEl = trackRef.current;
    if (!trackEl || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      measurePill(false);
    });
    ro.observe(trackEl);
    return () => ro.disconnect();
  }, [measurePill]);

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex items-center gap-0.5 rounded-[7px] p-0.5",
        fullWidth && "grid w-full",
        className
      )}
      style={{
        backgroundColor: "var(--bg-well)",
        ...(fullWidth
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined),
      }}
    >
      {/* Единый GPU-бегунок без shared-layout projection */}
      {pill.ready && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[5px]"
          style={{
            width: `${pill.width}px`,
            transform: `translate3d(${pill.left}px, 0, 0)`,
            backgroundColor: "var(--bg-surface)",
            boxShadow: "var(--shadow-control)",
            transition: pill.animate
              ? "transform 220ms var(--ease-arch), width 220ms var(--ease-arch)"
              : "none",
          }}
        />
      )}

      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[option.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={option.title ?? option.label}
            onClick={() => onChange(option.value)}
            className={cn(
              "ex-focus-ring relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[5px] font-medium select-none cursor-pointer transition-colors duration-150",
              size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-xs",
              fullWidth && "w-full min-w-0"
            )}
            style={{
              color: isActive ? "var(--ink-primary)" : "var(--ink-muted)",
              ...(!pill.ready && isActive
                ? {
                    backgroundColor: "var(--bg-surface)",
                    boxShadow: "var(--shadow-control)",
                  }
                : undefined),
            }}
          >
            {option.icon && (
              <span className="inline-flex shrink-0">{option.icon}</span>
            )}
            <span
              className={cn(
                "truncate",
                option.hideLabelOnMobile && "hidden sm:inline"
              )}
            >
              {option.label}
            </span>
            {option.badge !== undefined && option.badge !== 0 && (
              <span
                className="text-xs font-normal tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                {option.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
