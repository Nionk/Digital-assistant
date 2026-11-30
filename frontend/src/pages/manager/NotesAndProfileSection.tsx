import * as React from "react";
import { ChevronDown } from "lucide-react";
import type { ClientQueryExtracted } from "@/api/types";
import { createDefaultManualProfile } from "@/store/useManagerStore";
import { AiProgressBar, AiStatusText } from "@/components/ui/ai-shimmer-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ROLE_BADGE_LABELS, formatRub } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
  ExtractedProfilePanel,
  detectHorizonKey,
} from "./notes/ExtractedProfilePanel";

type BuilderInputMode = "params" | "brief";

interface NotesAndProfileSectionProps {
  notes: string;
  onNotesChange: (val: string) => void;
  isCollapsed: boolean;
  onToggleCollapsed: (collapsed: boolean) => void;
  isMatching: boolean;
  hasMatchResult: boolean;
  editableProfile: ClientQueryExtracted | undefined;
  onUpdateProfile: (
    updater: (prev: ClientQueryExtracted) => ClientQueryExtracted
  ) => void;
  onRunInitialMatch: () => void;
  onRematchWithOverride: (profileOverride?: ClientQueryExtracted) => void;
}

const MATCHING_STATUS_STEPS = [
  "Анализ параметров и приоритетов клиента…",
  "Поиск релевантных площадок в базе агентства…",
  "Оптимизация пакета без пересечения дат…",
  "Подготовка обращения и расчёт бюджета…",
] as const;

const HORIZON_SUMMARY_LABEL: Record<string, string> = {
  any: "Любой период",
  "30d": "30 дней",
  quarter: "Квартал",
  half: "Полгода",
  year: "Год",
  custom: "Свой период",
};

/**
 * Объединённый пульт подбора КП «По параметрам | Из брифа» (без нумерации 01/02/03):
 * - Позволяет мгновенно собирать КП вручную кликами и ползунком ИЛИ разбирать текстовый бриф через ИИ.
 * - После подбора сворачивается в кликабельную 4-колоночную сводку параметров.
 */
export function NotesAndProfileSection({
  notes,
  onNotesChange,
  isCollapsed,
  onToggleCollapsed,
  isMatching,
  hasMatchResult,
  editableProfile,
  onUpdateProfile,
  onRunInitialMatch,
  onRematchWithOverride,
}: NotesAndProfileSectionProps) {
  const [inputMode, setInputMode] = React.useState<BuilderInputMode>("params");

  const effectiveProfile = React.useMemo(
    () => editableProfile ?? createDefaultManualProfile(),
    [editableProfile]
  );

  const horizonKey = detectHorizonKey(
    effectiveProfile.date_from,
    effectiveProfile.date_to
  );

  const summaryGeo =
    (effectiveProfile.cities.length > 0
      ? effectiveProfile.cities
          .map((c) => (c === "Санкт-Петербург" ? "СПб" : c))
          .join(", ")
      : "Все города") + (effectiveProfile.include_online ? " + Онлайн" : "");

  const summaryRoles = effectiveProfile.required_roles
    .map((r) => ROLE_BADGE_LABELS[r])
    .join(", ");

  const summaryThemes =
    effectiveProfile.themes_keywords.length > 0
      ? effectiveProfile.themes_keywords.join(" · ")
      : "Любые темы";

  const handleResetParams = () => {
    const fresh = createDefaultManualProfile();
    onUpdateProfile(() => fresh);
  };

  return (
    <section className="ex-sheet relative">
      {/* Шапка пульта */}
      <div
        className="flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-2.5 rounded-t-[10px]"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            value={inputMode}
            options={[
              { value: "params", label: "По параметрам" },
              { value: "brief", label: "Из брифа" },
            ]}
            onChange={(mode) => {
              setInputMode(mode);
              if (isCollapsed) onToggleCollapsed(false);
            }}
            layoutId="builderInputModePill"
            ariaLabel="Способ задания параметров КП"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {!isCollapsed && inputMode === "params" && (
            <button
              type="button"
              disabled={isMatching}
              onClick={handleResetParams}
              className="ex-btn-ghost ex-focus-ring px-2 py-1 text-xs font-medium cursor-pointer disabled:opacity-45"
            >
              Сбросить
            </button>
          )}

          {hasMatchResult && (
            <button
              type="button"
              onClick={() => onToggleCollapsed(!isCollapsed)}
              className="ex-control ex-focus-ring inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
            >
              <span>{isCollapsed ? "Изменить" : "Свернуть"}</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-200",
                  !isCollapsed && "rotate-180"
                )}
                style={{ color: "var(--ink-muted)" }}
                strokeWidth={1.85}
              />
            </button>
          )}
        </div>
      </div>

      {/* Индикатор активного подбора */}
      {isMatching && (
        <div
          className="border-b px-4 py-3 space-y-2"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-hover)",
          }}
        >
          <AiStatusText
            active={isMatching}
            steps={MATCHING_STATUS_STEPS}
            intervalMs={3200}
          />
          <AiProgressBar active={isMatching} size="thin" />
        </div>
      )}

      {/* Свёрнутая кликабельная 4-колоночная сводка параметров после подбора */}
      {isCollapsed && hasMatchResult ? (
        <button
          type="button"
          onClick={() => onToggleCollapsed(false)}
          className="grid w-full grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x text-left text-xs transition-colors hover:bg-[var(--bg-hover)] cursor-pointer rounded-b-[10px]"
          style={{ borderColor: "var(--border-hairline)" }}
          title="Нажмите, чтобы скорректировать параметры подбора"
        >
          <div
            className="p-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div style={{ color: "var(--ink-muted)" }}>Бюджет и состав</div>
            <div
              className="mt-1 font-semibold tabular-nums truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {formatRub(effectiveProfile.total_budget_max)} ·{" "}
              {effectiveProfile.target_events_count} площ.
            </div>
          </div>
          <div
            className="p-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div style={{ color: "var(--ink-muted)" }}>География</div>
            <div
              className="mt-1 font-medium truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {summaryGeo}
            </div>
          </div>
          <div
            className="p-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div style={{ color: "var(--ink-muted)" }}>Период и роли</div>
            <div
              className="mt-1 font-medium truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {HORIZON_SUMMARY_LABEL[horizonKey]} · {summaryRoles}
            </div>
          </div>
          <div
            className="p-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div style={{ color: "var(--ink-muted)" }}>Тематики</div>
            <div
              className="mt-1 font-medium truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {summaryThemes}
            </div>
          </div>
        </button>
      ) : inputMode === "params" ? (
        <ExtractedProfilePanel
          editableProfile={effectiveProfile}
          hasMatchResult={hasMatchResult}
          isMatching={isMatching}
          onUpdateProfile={onUpdateProfile}
          onRunMatchWithParams={() => onRematchWithOverride(effectiveProfile)}
        />
      ) : (
        <div className="p-4 sm:p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="client-meeting-notes"
              className="font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              Бриф или заметки по клиенту
            </label>
            <span
              className="tabular-nums"
              style={{ color: "var(--ink-muted)" }}
            >
              {notes.trim().length > 0
                ? `${notes.trim().length} симв.`
                : "Минимум 10 символов"}
            </span>
          </div>

          <textarea
            id="client-meeting-notes"
            name="client_meeting_notes"
            rows={4}
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Задачи участия, интересующие темы, формат, города, период и бюджет…"
            className="ex-input w-full p-3 text-xs leading-relaxed scrollbar-thin"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span style={{ color: "var(--ink-muted)" }}>
              ИИ извлечёт параметры в соседнюю вкладку «По параметрам»
            </span>
            <button
              type="button"
              disabled={isMatching || notes.trim().length < 10}
              onClick={onRunInitialMatch}
              className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center gap-2 px-4 text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              <span>
                {isMatching
                  ? "Разбираем бриф…"
                  : "Разобрать бриф и подобрать"}
              </span>
              {!isMatching && <span>→</span>}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
