import * as React from "react";
import { AlertCircle, ChevronDown, History, Loader2 } from "lucide-react";
import type { ScraperRunDetailOut, ScraperSourceOut } from "@/api/types";
import { cn } from "@/lib/utils";
import {
  formatDateTimeRu,
  formatDurationLabel,
  resolveSourceTitle,
} from "./scraperFormatters";
import {
  RunMetricsStrip,
  RunStatusBadge,
  RunTriggerBadges,
  SourceLogsBreakdown,
} from "./ScraperSharedParts";

interface ScraperHistoryTabProps {
  runs: ScraperRunDetailOut[];
  isLoading: boolean;
  sources: ScraperSourceOut[];
  onOpenEventDetails?: (eventId: number) => void;
}

export function ScraperHistoryTab({
  runs,
  isLoading,
  sources,
  onOpenEventDetails,
}: ScraperHistoryTabProps) {
  const [expandedRunId, setExpandedRunId] = React.useState<number | null>(null);

  const sourcesByKey = React.useMemo(
    () => new Map(sources.map((src) => [src.source_key, src])),
    [sources]
  );

  if (isLoading && runs.length === 0) {
    return (
      <div
        className="flex items-center justify-center gap-2 py-8 text-xs"
        style={{ color: "var(--ink-muted)" }}
      >
        <Loader2
          className="h-4 w-4 animate-spin"
          style={{ color: "var(--accent)" }}
        />
        <span>Загрузка истории прогонов...</span>
      </div>
    );
  }

  if (runs.length === 0) {
    return (
      <div
        className="rounded-[8px] border px-4 py-8 text-center"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-hover)",
        }}
      >
        <History
          className="mx-auto h-7 w-7"
          style={{ color: "var(--ink-muted)" }}
          strokeWidth={1.5}
        />
        <p className="mt-2 text-xs" style={{ color: "var(--ink-muted)" }}>
          История прогонов пока пуста. Запустите мониторинг на первой вкладке.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {runs.map((run) => {
        const isExpanded = expandedRunId === run.id;
        const duration = formatDurationLabel(run.started_at, run.finished_at);

        return (
          <div
            key={run.id}
            className="rounded-[8px] border overflow-hidden"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <button
              type="button"
              onClick={() =>
                setExpandedRunId((prev) => (prev === run.id ? null : run.id))
              }
              aria-expanded={isExpanded}
              className="ex-focus-ring w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                backgroundColor: isExpanded ? "var(--bg-hover)" : undefined,
              }}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span
                    className="text-xs font-semibold truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {resolveSourceTitle(run.target_source_key, sourcesByKey)}
                  </span>
                  <RunStatusBadge status={run.status} />
                  <RunTriggerBadges
                    triggeredBy={run.triggered_by}
                    dryRun={run.dry_run}
                  />
                </div>

                <div
                  className="text-xs tabular-nums"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span>{formatDateTimeRu(run.started_at)}</span>
                  {run.finished_at && (
                    <span>
                      {" "}
                      → {formatDateTimeRu(run.finished_at)}
                      {duration ? ` (${duration})` : ""}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                <div
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs tabular-nums"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <span>
                    Новых:{" "}
                    <strong
                      style={{
                        color:
                          run.events_created > 0
                            ? "var(--dot-success)"
                            : "var(--ink-secondary)",
                      }}
                    >
                      {run.events_created}
                    </strong>
                  </span>
                  <span>
                    Обновл.:{" "}
                    <strong
                      style={{
                        color:
                          run.events_updated > 0
                            ? "var(--accent)"
                            : "var(--ink-secondary)",
                      }}
                    >
                      {run.events_updated}
                    </strong>
                  </span>
                  {run.errors_count > 0 && (
                    <span style={{ color: "var(--dot-danger)" }}>
                      Ошибок: {run.errors_count}
                    </span>
                  )}
                </div>

                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform duration-200",
                    isExpanded && "rotate-180"
                  )}
                  style={{
                    color: isExpanded ? "var(--accent)" : "var(--ink-muted)",
                  }}
                />
              </div>
            </button>

            <div className="ex-acc" data-open={isExpanded}>
              <div className="ex-acc-inner">
                <div
                  className="border-t p-3.5 space-y-3"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  {run.error_message && (
                    <div
                      className="flex items-start gap-2 rounded-[6px] border border-l-2 p-2.5 text-xs"
                      style={{
                        borderColor: "var(--border-hairline)",
                        borderLeftColor: "var(--dot-danger)",
                        backgroundColor: "var(--bg-hover)",
                        color: "var(--dot-danger)",
                      }}
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span className="break-words">{run.error_message}</span>
                    </div>
                  )}

                  <RunMetricsStrip run={run} />

                  <SourceLogsBreakdown
                    logs={run.source_logs}
                    isRunning={
                      run.status === "queued" || run.status === "running"
                    }
                    onOpenEventDetails={onOpenEventDetails}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
