import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  Radar,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import { useRunScraperMutation } from "@/api/queries";
import type {
  ScraperRunDetailOut,
  ScraperRunOut,
  ScraperSourceKey,
  ScraperSourceOut,
} from "@/api/types";
import { AiProgressBar, AiStatusText } from "@/components/ui/ai-shimmer-bar";
import {
  CustomSelect,
  type CustomSelectOption,
} from "@/components/ui/custom-select";
import { StatusDot } from "@/components/ui/status-dot";
import {
  formatDateTimeRu,
  formatDurationLabel,
  formatSourceSubLabel,
  resolveSourceTitle,
} from "./scraperFormatters";
import {
  RunMetricsStrip,
  RunStatusBadge,
  RunTriggerBadges,
  SourceLogsBreakdown,
} from "./ScraperSharedParts";

interface ScraperRunTabProps {
  sources: ScraperSourceOut[];
  isLoadingSources: boolean;
  selectedSource: ScraperSourceKey;
  onSelectSource: (key: ScraperSourceKey) => void;
  latestRun: ScraperRunDetailOut | null | undefined;
  isLoadingLatestRun: boolean;
  onSwitchToSourcesTab: () => void;
  onOpenEventDetails?: (eventId: number) => void;
}

interface ScraperFeedbackState {
  tone: "success" | "warning" | "error";
  title: string;
  message: string;
  statusBadge?: string;
}

function isAlreadyRunningResponse(res: ScraperRunOut): boolean {
  const lower = res.message.toLowerCase();
  return (
    lower.includes("уже выполняется") ||
    lower.includes("повторный запуск отклонен")
  );
}

export function ScraperRunTab({
  sources,
  isLoadingSources,
  selectedSource,
  onSelectSource,
  latestRun,
  isLoadingLatestRun,
  onSwitchToSourcesTab,
  onOpenEventDetails,
}: ScraperRunTabProps) {
  const runScraperMutation = useRunScraperMutation();

  const [maxUrlsInput, setMaxUrlsInput] = React.useState("");
  const [feedback, setFeedback] = React.useState<ScraperFeedbackState | null>(
    null
  );

  const sourcesByKey = React.useMemo(
    () => new Map(sources.map((src) => [src.source_key, src])),
    [sources]
  );

  const enabledAutoSources = React.useMemo(
    () =>
      sources.filter(
        (src) => src.is_enabled && src.adapter_type !== "manual_only"
      ),
    [sources]
  );

  const selectOptions = React.useMemo<CustomSelectOption<ScraperSourceKey>[]>(
    () => [
      {
        value: "all",
        label: "Все активные площадки (кроме отключённых и ручных)",
        subLabel: `${enabledAutoSources.length} акт.`,
      },
      ...sources.map((src) => ({
        value: src.source_key,
        label: src.display_name,
        subLabel: formatSourceSubLabel(src),
      })),
    ],
    [sources, enabledAutoSources.length]
  );

  const selectedSourceObj =
    selectedSource === "all" ? null : sourcesByKey.get(selectedSource) ?? null;

  const blockedReason = React.useMemo(() => {
    if (selectedSource === "all") {
      if (
        !isLoadingSources &&
        sources.length > 0 &&
        enabledAutoSources.length === 0
      ) {
        return "Нет активных автоматических площадок. Включите хотя бы одну площадку на вкладке «Площадки и настройки».";
      }
      return null;
    }
    if (!selectedSourceObj) {
      return isLoadingSources ? null : "Выбранная площадка не найдена в списке.";
    }
    if (selectedSourceObj.adapter_type === "manual_only") {
      return "Площадка работает только в режиме ручного импорта PDF/URL. Автоматический обход каталога недоступен.";
    }
    if (!selectedSourceObj.is_enabled) {
      return "Эта площадка отключена в настройках. Включите её на вкладке «Площадки и настройки», чтобы запустить мониторинг.";
    }
    return null;
  }, [
    selectedSource,
    selectedSourceObj,
    isLoadingSources,
    sources.length,
    enabledAutoSources.length,
  ]);

  const parsedMaxUrls = React.useMemo<{
    valid: boolean;
    value: number | null;
    error: string | null;
  }>(() => {
    const trimmed = maxUrlsInput.trim();
    if (!trimmed) return { valid: true, value: null, error: null };
    if (!/^\d+$/.test(trimmed)) {
      return {
        valid: false,
        value: null,
        error: "Укажите целое число от 1 до 50.",
      };
    }
    const num = Number(trimmed);
    if (num < 1 || num > 50) {
      return {
        valid: false,
        value: null,
        error: "Лимит новых URL должен быть в диапазоне от 1 до 50.",
      };
    }
    return { valid: true, value: num, error: null };
  }, [maxUrlsInput]);

  const isLatestActive =
    latestRun?.status === "queued" || latestRun?.status === "running";

  const canLaunch =
    !runScraperMutation.isPending &&
    !isLatestActive &&
    !blockedReason &&
    parsedMaxUrls.valid;

  const handleRun = async () => {
    setFeedback(null);
    if (!parsedMaxUrls.valid) {
      toast.error(parsedMaxUrls.error || "Некорректный лимит URL.");
      return;
    }

    try {
      const res = await runScraperMutation.mutateAsync({
        source_key: selectedSource,
        dry_run: false,
        max_urls_per_source: parsedMaxUrls.value,
      });

      if (res.status === "failed") {
        setFeedback({
          tone: "error",
          title: "Запуск парсера завершился ошибкой",
          message: res.message,
          statusBadge: "Ошибка",
        });
        toast.error(res.message);
        return;
      }

      if (res.status === "queued" && isAlreadyRunningResponse(res)) {
        setFeedback({
          tone: "warning",
          title: "Мониторинг уже выполняется",
          message: res.message,
          statusBadge: "В работе",
        });
        toast.warning(res.message);
        return;
      }

      setFeedback({
        tone: "success",
        title: "Задача мониторинга поставлена в очередь",
        message: res.message,
        statusBadge: "В очереди",
      });
      toast.success(res.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const detail =
          err.detail ||
          "Задача мониторинга уже выполняется в фоне. Дождитесь её завершения.";
        setFeedback({
          tone: "warning",
          title: "Мониторинг уже выполняется",
          message: detail,
          statusBadge: "В работе",
        });
        toast.warning(detail);
        return;
      }

      const message =
        err instanceof Error
          ? err.message
          : "Не удалось поставить задачу парсинга в очередь.";
      setFeedback({
        tone: "error",
        title: "Ошибка запуска скрейпера",
        message,
      });
      toast.error(message);
    }
  };

  const progressPercent = React.useMemo(() => {
    if (!latestRun || latestRun.sources_total <= 0) return 0;
    return Math.min(
      100,
      Math.round((latestRun.sources_done / latestRun.sources_total) * 100)
    );
  }, [latestRun]);

  const durationText = latestRun
    ? formatDurationLabel(latestRun.started_at, latestRun.finished_at)
    : null;

  const feedbackToneColor =
    feedback?.tone === "success"
      ? "var(--dot-success)"
      : feedback?.tone === "warning"
        ? "var(--dot-warning)"
        : "var(--dot-danger)";

  return (
    <div className="space-y-4">
      {/* Панель параметров запуска */}
      <div
        className="rounded-[8px] border p-4 space-y-3.5"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-hover)",
        }}
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-3 items-start">
          <div>
            <span
              className="mb-1.5 block text-xs font-medium"
              style={{ color: "var(--ink-secondary)" }}
            >
              Цель мониторинга
            </span>
            <CustomSelect<ScraperSourceKey>
              value={selectedSource}
              onChange={onSelectSource}
              options={selectOptions}
              disabled={runScraperMutation.isPending || isLoadingSources}
              ariaLabel="Цель мониторинга парсера"
              className="w-full"
              buttonClassName="w-full h-9 px-3 text-xs"
              menuClassName="w-full"
            />
          </div>

          <div>
            <label
              htmlFor="scraper-max-urls-input"
              className="mb-1.5 block text-xs font-medium"
              style={{ color: "var(--ink-secondary)" }}
            >
              Лимит URL (1–50)
            </label>
            <input
              id="scraper-max-urls-input"
              type="number"
              min={1}
              max={50}
              step={1}
              placeholder={
                selectedSourceObj
                  ? `По умолчанию: ${selectedSourceObj.max_urls_per_run}`
                  : "По настройкам"
              }
              value={maxUrlsInput}
              onChange={(e) => setMaxUrlsInput(e.target.value)}
              disabled={runScraperMutation.isPending}
              className="ex-input h-9 w-full px-3 text-xs tabular-nums"
              style={
                !parsedMaxUrls.valid
                  ? { borderColor: "var(--dot-danger)" }
                  : undefined
              }
            />
            {parsedMaxUrls.error && (
              <p
                className="mt-1 text-xs"
                style={{ color: "var(--dot-danger)" }}
              >
                {parsedMaxUrls.error}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Новые и обновлённые площадки появятся в базе автоматически после
            завершения обхода.
          </p>

          <button
            type="button"
            disabled={!canLaunch}
            onClick={handleRun}
            className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center justify-center gap-1.5 px-4 text-xs font-medium shrink-0 cursor-pointer"
          >
            {runScraperMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Запуск...</span>
              </>
            ) : isLatestActive ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Мониторинг в работе...</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Запустить парсер</span>
              </>
            )}
          </button>
        </div>

        {blockedReason && (
          <div
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-[8px] border border-l-2 px-3.5 py-2.5 text-xs"
            style={{
              borderColor: "var(--border-hairline)",
              borderLeftColor: "var(--dot-warning)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-primary)",
            }}
          >
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: "var(--dot-warning)" }}
                strokeWidth={1.75}
              />
              <span>{blockedReason}</span>
            </div>
            {selectedSourceObj &&
              selectedSourceObj.adapter_type !== "manual_only" &&
              !selectedSourceObj.is_enabled && (
                <button
                  type="button"
                  onClick={onSwitchToSourcesTab}
                  className="ex-control ex-focus-ring inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                  style={{ color: "var(--ink-primary)" }}
                >
                  <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>К настройкам площадок</span>
                </button>
              )}
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className="rounded-[8px] border border-l-2 p-3.5 text-xs space-y-1.5"
            style={{
              borderColor: "var(--border-hairline)",
              borderLeftColor: feedbackToneColor,
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-1.5 font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                {feedback.tone === "success" ? (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    style={{ color: "var(--dot-success)" }}
                  />
                ) : feedback.tone === "warning" ? (
                  <AlertTriangle
                    className="h-4 w-4 shrink-0"
                    style={{ color: "var(--dot-warning)" }}
                  />
                ) : (
                  <AlertCircle
                    className="h-4 w-4 shrink-0"
                    style={{ color: "var(--dot-danger)" }}
                  />
                )}
                <span>{feedback.title}</span>
              </div>
              {feedback.statusBadge && (
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0"
                  style={{ color: feedbackToneColor }}
                >
                  <StatusDot
                    tone={
                      feedback.tone === "success"
                        ? "success"
                        : feedback.tone === "warning"
                          ? "warning"
                          : "danger"
                    }
                    size="sm"
                  />
                  <span>{feedback.statusBadge}</span>
                </span>
              )}
            </div>
            <p
              className="leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              {feedback.message}
            </p>
          </div>
        )}
      </div>

      {/* Live-панель последнего/текущего прогона */}
      <div
        className="rounded-[8px] border p-4 space-y-3.5"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex items-center gap-2">
            {isLatestActive ? (
              <StatusDot tone="success" size="md" pulse />
            ) : (
              <Radar
                className="h-4 w-4"
                style={{ color: "var(--accent)" }}
                strokeWidth={1.75}
              />
            )}
            <h3
              className="text-sm font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              {isLatestActive
                ? "Текущий прогон (live-обновление)"
                : "Последний прогон парсера"}
            </h3>
          </div>

          {latestRun && (
            <div className="flex flex-wrap items-center gap-1.5">
              <RunStatusBadge status={latestRun.status} />
              <RunTriggerBadges
                triggeredBy={latestRun.triggered_by}
                dryRun={latestRun.dry_run}
              />
            </div>
          )}
        </div>

        {isLoadingLatestRun && latestRun === undefined ? (
          <div
            className="flex items-center justify-center gap-2 py-6 text-xs"
            style={{ color: "var(--ink-muted)" }}
          >
            <Loader2
              className="h-4 w-4 animate-spin"
              style={{ color: "var(--accent)" }}
            />
            <span>Загрузка статуса прогона...</span>
          </div>
        ) : !latestRun ? (
          <div
            className="rounded-[8px] border px-4 py-6 text-center text-xs"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-hover)",
              color: "var(--ink-muted)",
            }}
          >
            Запусков мониторинга ещё не было. Выберите площадку и запустите
            первый обход.
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div style={{ color: "var(--ink-muted)" }}>
                <span>Цель: </span>
                <span
                  className="font-semibold"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {resolveSourceTitle(
                    latestRun.target_source_key,
                    sourcesByKey
                  )}
                </span>
              </div>

              <div
                className="text-xs tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                <span>Старт: {formatDateTimeRu(latestRun.started_at)}</span>
                {latestRun.finished_at && (
                  <span>
                    {" "}
                    · Финиш: {formatDateTimeRu(latestRun.finished_at)}
                    {durationText ? ` (${durationText})` : ""}
                  </span>
                )}
              </div>
            </div>

            {isLatestActive && (
              <div
                className="space-y-2.5 rounded-[8px] border p-3.5"
                style={{
                  borderColor: "var(--border-control)",
                  backgroundColor: "var(--bg-hover)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <AiStatusText
                    active={isLatestActive}
                    steps={
                      latestRun.status === "queued"
                        ? [
                            "Подготовка очереди и инициализация краулера...",
                            "Подключение к каталогам площадок...",
                          ]
                        : latestRun.sources_done === 0
                          ? [
                              "Сканируем каталоги и собираем релевантные ссылки...",
                              "Фильтруем дубликаты и проверяем досье событий...",
                            ]
                          : [
                              "Обработка площадок и извлечение программ…",
                              "Проверка изменений и обновление карточек…",
                            ]
                    }
                    className="flex-1 min-w-[200px]"
                  />
                  <div
                    className="flex items-center gap-2 shrink-0 text-xs tabular-nums"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <span>
                      Площадки:{" "}
                      <strong style={{ color: "var(--ink-primary)" }}>
                        {latestRun.sources_done} /{" "}
                        {latestRun.sources_total > 0
                          ? latestRun.sources_total
                          : "—"}
                      </strong>
                    </span>
                    {latestRun.sources_total > 0 && (
                      <span
                        className="font-semibold"
                        style={{ color: "var(--accent)" }}
                      >
                        {progressPercent}%
                      </span>
                    )}
                  </div>
                </div>
                <AiProgressBar
                  active={isLatestActive}
                  size="md"
                  progressPercent={
                    latestRun.sources_total > 0 ? progressPercent : null
                  }
                />
              </div>
            )}

            {latestRun.status === "failed" && latestRun.error_message && (
              <div
                className="flex items-start gap-2 rounded-[8px] border border-l-2 p-3 text-xs"
                style={{
                  borderColor: "var(--border-hairline)",
                  borderLeftColor: "var(--dot-danger)",
                  backgroundColor: "var(--bg-hover)",
                }}
              >
                <AlertCircle
                  className="h-4 w-4 shrink-0 mt-0.5"
                  style={{ color: "var(--dot-danger)" }}
                />
                <div className="space-y-0.5">
                  <div
                    className="font-semibold"
                    style={{ color: "var(--dot-danger)" }}
                  >
                    Причина сбоя прогона
                  </div>
                  <div
                    className="break-words"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {latestRun.error_message}
                  </div>
                </div>
              </div>
            )}

            <RunMetricsStrip run={latestRun} />

            <div className="space-y-2">
              <div
                className="text-xs font-medium tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                Детализация по площадкам ({latestRun.source_logs.length})
              </div>
              <SourceLogsBreakdown
                logs={latestRun.source_logs}
                isRunning={isLatestActive}
                onOpenEventDetails={onOpenEventDetails}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
