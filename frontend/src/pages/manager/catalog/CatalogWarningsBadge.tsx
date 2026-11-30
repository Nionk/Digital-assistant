import { StatusDot } from "@/components/ui/status-dot";
import { humanizeMissingDataWarnings } from "@/lib/warnings";
import { cn } from "@/lib/utils";

interface CatalogWarningsBadgeProps {
  warnings: readonly string[];
  className?: string;
}

/**
 * Лаконичный индикатор недостающих данных площадки без рамок и пастельных пилюль.
 * Полный список подсказок доступен в нативном tooltip по наведению.
 */
export function CatalogWarningsBadge({
  warnings,
  className,
}: CatalogWarningsBadgeProps) {
  const humanized = humanizeMissingDataWarnings(warnings);
  if (humanized.length === 0) return null;

  const tooltip = `Уточнить данные:\n${humanized.map((w) => `• ${w}`).join("\n")}`;

  return (
    <span
      title={tooltip}
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-medium tabular-nums",
        className
      )}
      style={{ color: "var(--dot-warning)" }}
    >
      <StatusDot tone="warning" size="sm" />
      <span>Замечаний: {humanized.length}</span>
    </span>
  );
}
