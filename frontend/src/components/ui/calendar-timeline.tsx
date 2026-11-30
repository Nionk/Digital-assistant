import {
  checkDateConflicts,
  formatEventDateUnified,
  type DateSpanItem,
} from "@/lib/formatters";
import { StatusDot } from "@/components/ui/status-dot";
import { cn } from "@/lib/utils";

interface CalendarTimelineProps {
  items: (DateSpanItem & { city?: string | null; roleLabel?: string })[];
  className?: string;
  compact?: boolean;
}

/**
 * Хронологическая шкала дат пакета в единой полярности Уровня 1 (--bg-surface)
 * без инверсных бежевых вкладок и декоративных звёздочек.
 */
export function CalendarTimeline({
  items,
  className,
  compact = false,
}: CalendarTimelineProps) {
  if (items.length === 0) return null;

  const uniqueItems: (DateSpanItem & {
    city?: string | null;
    roleLabel?: string;
  })[] = [];
  const seenEventIds = new Set<number>();
  for (const item of items) {
    if (seenEventIds.has(item.event_id)) continue;
    seenEventIds.add(item.event_id);
    uniqueItems.push(item);
  }

  const sorted = [...uniqueItems].sort((a, b) =>
    a.start_date.localeCompare(b.start_date)
  );
  const { hasConflict, conflictDescription } = checkDateConflicts(sorted);

  return (
    <div
      className={cn("ex-sheet p-4", className)}
      style={
        hasConflict ? { borderColor: "var(--dot-danger)" } : undefined
      }
    >
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 text-xs"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <span className="font-semibold" style={{ color: "var(--ink-primary)" }}>
          График участия по датам
        </span>

        {hasConflict ? (
          <span
            className="inline-flex items-center gap-1.5 font-medium"
            style={{ color: "var(--dot-danger)" }}
          >
            <StatusDot tone="danger" size="sm" />
            <span>{conflictDescription || "Обнаружено наложение дат"}</span>
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1.5 font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            <StatusDot tone="success" size="sm" />
            <span>Календарь сверен · накладок нет</span>
          </span>
        )}
      </div>

      <div
        className={cn(
          "mt-3 grid gap-2.5",
          compact
            ? "grid-cols-1 sm:grid-cols-3"
            : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
        )}
      >
        {sorted.map((ev, index) => {
          const dateLine = formatEventDateUnified(ev.start_date, ev.end_date);
          const loc = ev.is_online ? "Онлайн" : ev.city || "Россия";

          return (
            <div
              key={`${ev.event_id}-${index}`}
              className="flex items-center gap-3 rounded-[8px] border px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--bg-hover)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <span
                className="font-mono text-xs font-medium tabular-nums shrink-0"
                style={{ color: "var(--ink-muted)" }}
              >
                0{index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className="flex items-center gap-1.5 tabular-nums"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span
                    className="font-semibold"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {dateLine}
                  </span>
                  <span>·</span>
                  <span className="truncate">{loc}</span>
                </div>
                <p
                  className="mt-0.5 truncate font-medium"
                  style={{ color: "var(--ink-secondary)" }}
                  title={ev.canonical_title}
                >
                  {ev.canonical_title}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
