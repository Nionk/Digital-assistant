import * as React from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
} from "lucide-react";
import type {
  ScraperRunDetailOut,
  ScraperRunSavedEventOut,
  ScraperRunSourceLogOut,
  ScraperRunStatus,
} from "@/api/types";
import { StatusDot } from "@/components/ui/status-dot";
import {
  formatShortDateRu,
  getRunStatusMeta,
  getTriggerLabel,
} from "./scraperFormatters";

export function RunStatusBadge({ status }: { status: ScraperRunStatus }) {
  const meta = getRunStatusMeta(status);
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs font-medium"
      style={{ color: "var(--ink-primary)" }}
    >
      {meta.isActive ? (
        <Loader2
          className="h-3.5 w-3.5 animate-spin shrink-0"
          style={{ color: "var(--accent)" }}
        />
      ) : (
        <StatusDot tone={meta.tone} size="md" />
      )}
      <span>{meta.label}</span>
    </span>
  );
}

export function RunTriggerBadges({
  triggeredBy,
  dryRun,
}: {
  triggeredBy: string;
  dryRun: boolean;
}) {
  const trigger = getTriggerLabel(triggeredBy, dryRun);
  return (
    <span
      className="text-xs font-medium"
      style={{
        color: trigger.isDryRun ? "var(--accent)" : "var(--ink-muted)",
      }}
    >
      · {trigger.label}
    </span>
  );
}

export function RunMetricsStrip({ run }: { run: ScraperRunDetailOut }) {
  const rejectedTotal =
    run.rejected_b2c + run.rejected_geo + run.rejected_past;
  const rejectedTooltip = `Непрофильные (B2C): ${run.rejected_b2c} · Не РФ/онлайн: ${run.rejected_geo} · Прошедшие: ${run.rejected_past}`;

  const metrics = [
    {
      label: "Найдено ссылок",
      value: run.urls_discovered,
      color: "var(--ink-primary)",
      title: undefined as string | undefined,
    },
    {
      label: "Добавлено",
      value: run.events_created,
      color:
        run.events_created > 0 ? "var(--dot-success)" : "var(--ink-muted)",
      title: undefined as string | undefined,
    },
    {
      label: "Обновлено",
      value: run.events_updated,
      color: run.events_updated > 0 ? "var(--accent)" : "var(--ink-muted)",
      title: undefined as string | undefined,
    },
    {
      label: "Отсеяно",
      value: rejectedTotal,
      color: "var(--ink-secondary)",
      title: rejectedTooltip,
    },
    {
      label: "Ошибок",
      value: run.errors_count,
      color: run.errors_count > 0 ? "var(--dot-danger)" : "var(--ink-muted)",
      title: undefined as string | undefined,
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {metrics.map((m) => (
        <div
          key={m.label}
          title={m.title}
          className="rounded-[6px] border px-3 py-2"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-hover)",
          }}
        >
          <div
            className="text-xs leading-tight"
            style={{ color: "var(--ink-muted)" }}
          >
            {m.label}
          </div>
          <div
            className="mt-1 text-sm font-semibold tabular-nums"
            style={{ color: m.color }}
          >
            {m.value}
          </div>
        </div>
      ))}
    </div>
  );
}

function SavedEventRow({
  event,
  onOpenEventDetails,
}: {
  event: ScraperRunSavedEventOut;
  onOpenEventDetails?: (eventId: number) => void;
}) {
  const isCreated = event.action === "created";
  const isNeedsEnrichment = event.data_status === "needs_enrichment";
  const formattedDate = formatShortDateRu(event.start_date);
  const canOpenDrawer = Boolean(event.event_id && onOpenEventDetails);

  return (
    <div
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-[6px] border px-3 py-2.5 transition-colors duration-150 hover:border-[var(--border-control)]"
      style={{
        borderColor: "var(--border-hairline)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0"
            style={{
              color: isCreated ? "var(--dot-success)" : "var(--accent)",
            }}
          >
            <StatusDot tone={isCreated ? "success" : "accent"} size="sm" />
            <span>{isCreated ? "Создано" : "Обновлено"}</span>
          </span>

          {isNeedsEnrichment && (
            <span
              className="inline-flex items-center gap-1 text-xs shrink-0"
              style={{ color: "var(--dot-warning)" }}
            >
              <span>· Дозаполнить</span>
            </span>
          )}

          {canOpenDrawer ? (
            <button
              type="button"
              onClick={() => onOpenEventDetails?.(event.event_id!)}
              title="Открыть паспорт мероприятия в каталоге"
              className="ex-focus-ring inline-flex items-center gap-1 text-left text-xs font-semibold transition-colors hover:text-[var(--accent)] cursor-pointer min-w-0"
              style={{ color: "var(--ink-primary)" }}
            >
              <span className="break-words">{event.title}</span>
              <ChevronRight
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: "var(--accent)" }}
              />
            </button>
          ) : (
            <span
              className="text-xs font-semibold break-words"
              style={{ color: "var(--ink-primary)" }}
            >
              {event.title}
            </span>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
          style={{ color: "var(--ink-muted)" }}
        >
          {formattedDate && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Calendar className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>{formattedDate}</span>
            </span>
          )}
          {event.city && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>{event.city}</span>
            </span>
          )}
          {event.url && (
            <a
              href={event.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs hover:underline truncate max-w-[300px]"
              style={{ color: "var(--accent)" }}
            >
              <span className="truncate">{event.url}</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function CandidateUrlsPreview({ urls }: { urls: string[] }) {
  const [expanded, setExpanded] = React.useState(false);
  const visibleUrls = expanded ? urls : urls.slice(0, 5);
  const hiddenCount = Math.max(0, urls.length - 5);

  return (
    <div className="space-y-2">
      <div
        className="flex items-center justify-between gap-2 text-xs font-medium"
        style={{ color: "var(--ink-muted)" }}
      >
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Link2
            className="h-3.5 w-3.5"
            style={{ color: "var(--accent)" }}
            strokeWidth={1.75}
          />
          <span>Отобранные URL ({urls.length})</span>
        </span>
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="ex-focus-ring text-xs font-medium hover:underline cursor-pointer"
            style={{ color: "var(--accent)" }}
          >
            {expanded ? "Свернуть" : `Показать все (+${hiddenCount})`}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {visibleUrls.map((url, idx) => (
          <a
            key={`${url}-${idx}`}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-[5px] border px-2 py-1 font-mono text-xs transition-colors hover:border-[var(--accent)] max-w-full"
            style={{
              borderColor: "var(--border-control)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--accent)",
            }}
          >
            <span className="truncate max-w-[280px]">{url}</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        ))}
      </div>
    </div>
  );
}

export function SourceLogsBreakdown({
  logs,
  isRunning,
  onOpenEventDetails,
}: {
  logs: ScraperRunSourceLogOut[];
  isRunning?: boolean;
  onOpenEventDetails?: (eventId: number) => void;
}) {
  if (logs.length === 0) {
    return (
      <div
        className="rounded-[8px] border px-3.5 py-3 text-xs"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-hover)",
          color: "var(--ink-muted)",
        }}
      >
        {isRunning
          ? "Ожидаем завершения обработки первой площадки..."
          : "Детализация по площадкам отсутствует."}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {logs.map((log, idx) => {
        const rejectedTotal =
          log.rejected_b2c + log.rejected_geo + log.rejected_past;
        const savedEvents = log.saved_events ?? [];
        const candidateUrls = log.candidate_urls ?? [];
        const hasDetails = savedEvents.length > 0 || candidateUrls.length > 0;

        return (
          <div
            key={`${log.source_key}-${idx}`}
            className="rounded-[8px] border overflow-hidden"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {/* Сводная строка площадки */}
            <div
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-3.5 py-2.5"
              style={{ backgroundColor: "var(--bg-hover)" }}
            >
              <div className="min-w-0">
                <div
                  className="text-xs font-semibold truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {log.display_name || log.source_key}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                <span style={{ color: "var(--ink-muted)" }}>
                  Ссылок:{" "}
                  <strong style={{ color: "var(--ink-primary)" }}>
                    {log.discovered_total}
                  </strong>
                  {log.selected_new_count > 0 && (
                    <span> (отобрано {log.selected_new_count})</span>
                  )}
                </span>

                <span style={{ color: "var(--ink-muted)" }}>
                  Добавлено:{" "}
                  <strong
                    style={{
                      color:
                        log.events_created > 0
                          ? "var(--dot-success)"
                          : "var(--ink-secondary)",
                    }}
                  >
                    {log.events_created}
                  </strong>
                </span>

                <span style={{ color: "var(--ink-muted)" }}>
                  Обновлено:{" "}
                  <strong
                    style={{
                      color:
                        log.events_updated > 0
                          ? "var(--accent)"
                          : "var(--ink-secondary)",
                    }}
                  >
                    {log.events_updated}
                  </strong>
                </span>

                <span
                  style={{ color: "var(--ink-muted)" }}
                  title={`Непрофильные (B2C): ${log.rejected_b2c} · Не РФ/онлайн: ${log.rejected_geo} · Прошедшие: ${log.rejected_past}`}
                >
                  Отсеяно:{" "}
                  <strong style={{ color: "var(--ink-secondary)" }}>
                    {rejectedTotal}
                  </strong>
                </span>

                {log.error ? (
                  <span
                    className="inline-flex items-center gap-1 text-xs"
                    style={{ color: "var(--dot-danger)" }}
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span className="break-words max-w-[260px]">
                      {log.error}
                    </span>
                  </span>
                ) : log.errors_count > 0 ? (
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--dot-warning)" }}
                  >
                    Ошибок карточек: {log.errors_count}
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-medium"
                    style={{ color: "var(--dot-success)" }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>ОК</span>
                  </span>
                )}
              </div>
            </div>

            {hasDetails && (
              <div
                className="border-t px-3.5 py-3 space-y-2"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                {savedEvents.length > 0 ? (
                  <div className="space-y-2">
                    <div
                      className="text-xs font-medium tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Обработанные мероприятия ({savedEvents.length})
                    </div>
                    <div className="space-y-1.5">
                      {savedEvents.map((ev, evIdx) => (
                        <SavedEventRow
                          key={`${ev.event_id ?? "ev"}-${evIdx}`}
                          event={ev}
                          onOpenEventDetails={onOpenEventDetails}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <CandidateUrlsPreview urls={candidateUrls} />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
