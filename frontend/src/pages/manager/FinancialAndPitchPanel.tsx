import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import * as React from "react";
import type { ComputedFinancialSummary } from "@/store/useManagerStore";
import { AiProgressBar, AiStatusText } from "@/components/ui/ai-shimmer-bar";
import { StatusDot } from "@/components/ui/status-dot";
import { formatRub } from "@/lib/formatters";
import { cn } from "@/lib/utils";

interface FinancialAndPitchPanelProps {
  companyName: string;
  summary: ComputedFinancialSummary;
  pitchText: string;
  onPitchChange: (text: string) => void;
  onGeneratePitch: () => void;
  isGeneratingPitch: boolean;
  onPublish: () => void;
  isPublishing: boolean;
  publishedUrl: string | null;
  onCopyLink: (url: string) => Promise<boolean> | boolean | void;
}

const PITCH_AI_STEPS = [
  "Анализируем выбранный состав площадок и тарифы…",
  "Учитываем задачи клиента и лимит бюджета…",
  "Формулируем персональное обращение к клиенту…",
] as const;

export function FinancialAndPitchPanel({
  companyName,
  summary,
  pitchText,
  onPitchChange,
  onGeneratePitch,
  isGeneratingPitch,
  onPublish,
  isPublishing,
  publishedUrl,
  onCopyLink,
}: FinancialAndPitchPanelProps) {
  const [copied, setCopied] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    setCopied(false);
  }, [publishedUrl]);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(Math.max(el.scrollHeight, 128), 380);
    el.style.height = `${nextHeight}px`;
  }, [pitchText]);

  const budgetRatioPct =
    summary.budgetMax > 0
      ? Math.min(100, Math.round((summary.totalPrice / summary.budgetMax) * 100))
      : 0;

  const handleCopy = async (url: string) => {
    const ok = await onCopyLink(url);
    if (ok === false) return;
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  return (
    <div className="xl:sticky xl:top-[72px] space-y-4">
      {/* Карточка 1: Сводка предложения */}
      <div className="ex-sheet p-5 space-y-3.5">
        <div
          className="flex items-baseline justify-between gap-2 border-b pb-3"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="min-w-0">
            <div
              className="text-xs font-medium"
              style={{ color: "var(--ink-muted)" }}
            >
              Сводка предложения
            </div>
            <div
              className="mt-0.5 truncate text-sm font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              {companyName}
            </div>
          </div>
          <span
            className="shrink-0 text-xs font-semibold tabular-nums"
            style={{ color: "var(--ink-secondary)" }}
          >
            {summary.includedRows.length} площ.
          </span>
        </div>

        <div>
          <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Организационные взносы
          </div>
          <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
            <span
              className="text-2xl font-bold tracking-tight"
              style={{ color: "var(--ink-primary)" }}
            >
              {formatRub(summary.totalPrice)}
            </span>
            {summary.freeIncludedCount > 0 && (
              <span
                className="text-xs font-medium"
                style={{ color: "var(--dot-success)" }}
              >
                {summary.freeIncludedCount === summary.includedRows.length
                  ? "Все бесплатные"
                  : `из них ${summary.freeIncludedCount} беспл.`}
              </span>
            )}
          </div>
        </div>

        {summary.budgetMax > 0 && (
          <div
            className="space-y-1.5 border-t pt-3"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span style={{ color: "var(--ink-muted)" }}>Лимит бюджета</span>
              <span
                className="font-medium"
                style={{ color: "var(--ink-primary)" }}
              >
                {formatRub(summary.budgetMax)}
              </span>
            </div>

            <div
              className="h-1.5 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--bg-well)" }}
            >
              <div
                className="h-full rounded-full transition-[width] duration-200"
                style={{
                  width: `${budgetRatioPct}%`,
                  backgroundColor: summary.isOverBudget
                    ? "var(--dot-danger)"
                    : "var(--cta-bg)",
                }}
              />
            </div>

            {summary.isOverBudget && (
              <div
                className="flex items-start gap-1.5 pt-1 text-xs font-medium"
                style={{
                  color: summary.isWithinTolerance10Pct
                    ? "var(--dot-warning)"
                    : "var(--dot-danger)",
                }}
              >
                <StatusDot
                  tone={summary.isWithinTolerance10Pct ? "warning" : "danger"}
                  size="sm"
                  className="mt-1.5"
                />
                <span>
                  {summary.isWithinTolerance10Pct
                    ? "Превышение в пределах допуска +10%"
                    : `Превышение лимита на ${formatRub(
                        summary.totalPrice - summary.budgetMax
                      )}`}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Карточка 2: Обращение к клиенту и публикация */}
      <div className="ex-sheet p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3
            className="text-sm font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Обращение к клиенту
          </h3>

          <button
            type="button"
            disabled={isGeneratingPitch || summary.includedRows.length === 0}
            onClick={onGeneratePitch}
            title={
              summary.includedRows.length === 0
                ? "Выберите хотя бы одно мероприятие в конструкторе"
                : "Сгенерировать обращение через ИИ по текущему составу пакета"
            }
            className="ex-btn-ghost ex-focus-ring inline-flex h-7 items-center gap-1.5 px-2 text-xs font-medium cursor-pointer disabled:opacity-45"
          >
            {isGeneratingPitch ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Обновляем…</span>
              </>
            ) : (
              <span>Обновить ИИ</span>
            )}
          </button>
        </div>

        <div className="ex-acc" data-open={isGeneratingPitch}>
          <div className="ex-acc-inner">
            <div
              className="mb-2 rounded-[6px] border px-3 py-2 space-y-1.5"
              style={{
                backgroundColor: "var(--bg-hover)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <AiStatusText
                active={isGeneratingPitch}
                steps={PITCH_AI_STEPS}
                intervalMs={2400}
              />
              <AiProgressBar active={isGeneratingPitch} size="thin" />
            </div>
          </div>
        </div>

        <div>
          <textarea
            ref={textareaRef}
            id="client-pitch-text"
            name="client_pitch_text"
            aria-label="Персональное обращение к клиенту"
            value={pitchText}
            onChange={(e) => onPitchChange(e.target.value)}
            disabled={isGeneratingPitch}
            placeholder="Напишите сопроводительное обращение или нажмите «Обновить ИИ»…"
            style={{ minHeight: "128px", maxHeight: "380px" }}
            className={cn(
              "ex-input block w-full resize-y p-3 text-xs leading-relaxed overflow-y-auto scrollbar-thin transition-opacity duration-150",
              isGeneratingPitch && "opacity-50"
            )}
          />
          <div
            className="mt-1.5 text-right text-xs tabular-nums"
            style={{ color: "var(--ink-muted)" }}
          >
            {pitchText.trim().length > 0
              ? `${pitchText.trim().length} симв.`
              : "Текст пока пуст"}
          </div>
        </div>

        <button
          type="button"
          disabled={isPublishing || summary.includedRows.length === 0}
          onClick={onPublish}
          className="ex-btn-cta ex-focus-ring inline-flex h-10 w-full items-center justify-center gap-2 px-4 text-xs font-semibold cursor-pointer disabled:opacity-45"
        >
          {isPublishing ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Публикация витрины…</span>
            </>
          ) : (
            <span>Опубликовать витрину и скопировать ссылку</span>
          )}
        </button>

        {publishedUrl && (
          <div
            className="rounded-[8px] border p-3 space-y-2.5 text-xs"
            style={{
              backgroundColor: "var(--bg-hover)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{ color: "var(--ink-primary)" }}
              >
                <StatusDot tone="success" size="sm" />
                <span>Витрина активна</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCopy(publishedUrl)}
                className="ex-control ex-focus-ring inline-flex h-8 items-center justify-center gap-1.5 text-xs font-medium cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5"
                      style={{ color: "var(--dot-success)" }}
                    />
                    <span>Скопировано</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Скопировать</span>
                  </>
                )}
              </button>

              <a
                href={publishedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ex-action-soft ex-focus-ring inline-flex h-8 items-center justify-center gap-1.5 text-xs font-medium"
              >
                <span>Открыть</span>
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
