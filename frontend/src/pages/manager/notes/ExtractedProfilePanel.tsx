import * as React from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { useManagerEventsCatalog } from "@/api/queries";
import type {
  CatalogEventItemOut,
  ClientQueryExtracted,
  EventFormat,
  ParticipationRole,
} from "@/api/types";
import { DateInput } from "@/components/ui/date-input";
import {
  SearchableMultiSelectPopover,
  type MultiSelectOption,
} from "@/components/ui/searchable-multi-select-popover";
import { StatusDot } from "@/components/ui/status-dot";
import {
  FORMAT_LABELS,
  ROLE_BADGE_LABELS,
  formatNumberCompact,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";

/**
 * Нелинейная ступенчатая шкала бюджета (все значения > 0 по контракту бэкенда).
 */
export const BUDGET_STEPS = [
  10_000, 20_000, 30_000, 40_000, 50_000, 75_000, 100_000, 150_000, 200_000,
  250_000, 300_000, 400_000, 500_000, 600_000, 750_000, 1_000_000, 1_500_000,
  2_000_000, 3_000_000, 5_000_000,
] as const;

const BUDGET_ANCHORS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 10_000, label: "10к" },
  { value: 50_000, label: "50к" },
  { value: 150_000, label: "150к" },
  { value: 300_000, label: "300к" },
  { value: 600_000, label: "600к" },
  { value: 1_000_000, label: "1 млн" },
  { value: 3_000_000, label: "3 млн" },
  { value: 5_000_000, label: "5 млн" },
];

type HorizonKey = "any" | "30d" | "quarter" | "half" | "year" | "custom";

const HORIZON_PRESETS: ReadonlyArray<{
  key: Exclude<HorizonKey, "custom">;
  label: string;
  days: number | null;
}> = [
  { key: "any", label: "Любой", days: null },
  { key: "30d", label: "30 дней", days: 30 },
  { key: "quarter", label: "Квартал", days: 90 },
  { key: "half", label: "Полгода", days: 180 },
  { key: "year", label: "Год", days: 365 },
];

const ALL_ROLES: ParticipationRole[] = ["delegate", "speaker", "sponsor"];

const ALL_EVENT_FORMATS: EventFormat[] = [
  "forum",
  "conference",
  "roundtable",
  "business_breakfast",
  "session",
];

function toIsoLocal(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysIso(days: number): { from: string; to: string } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return { from: toIsoLocal(now), to: toIsoLocal(end) };
}

export function detectHorizonKey(
  dateFrom: string | null,
  dateTo: string | null
): HorizonKey {
  if (!dateFrom && !dateTo) return "any";
  if (!dateFrom || !dateTo) return "custom";
  const todayIso = toIsoLocal(new Date());
  if (dateFrom !== todayIso) return "custom";
  const diffDays = Math.round(
    (new Date(`${dateTo}T00:00:00`).getTime() -
      new Date(`${dateFrom}T00:00:00`).getTime()) /
      (1000 * 60 * 60 * 24)
  );
  if (Math.abs(diffDays - 30) <= 2) return "30d";
  if (Math.abs(diffDays - 90) <= 3) return "quarter";
  if (Math.abs(diffDays - 180) <= 5) return "half";
  if (Math.abs(diffDays - 365) <= 6) return "year";
  return "custom";
}

function findNearestBudgetStepIndex(value: number): number {
  let bestIdx = 0;
  let bestDiff = Infinity;
  BUDGET_STEPS.forEach((step, idx) => {
    const diff = Math.abs(step - value);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

/** Локальная оценка охвата каталога до клика «Подобрать пакет» без лишних запросов. */
function estimateCatalogReach(
  events: CatalogEventItemOut[],
  profile: ClientQueryExtracted
): number {
  const todayIso = toIsoLocal(new Date());
  const citySet = new Set(profile.cities.map((c) => c.trim().toLowerCase()));
  const roleSet = new Set(profile.required_roles);
  const formatSet = new Set(profile.preferred_formats);
  const themeNeedles = profile.themes_keywords.map((t) => t.toLowerCase());

  let count = 0;
  for (const ev of events) {
    // Только актуальные площадки (не прошедшие)
    if (ev.end_date < todayIso) continue;
    // География
    if (ev.is_online) {
      if (!profile.include_online) continue;
    } else if (citySet.size > 0) {
      const evCity = (ev.city || "").trim().toLowerCase();
      if (!citySet.has(evCity)) continue;
    }
    // Горизонт дат
    if (profile.date_from && ev.end_date < profile.date_from) continue;
    if (profile.date_to && ev.start_date > profile.date_to) continue;
    // Форматы
    if (
      formatSet.size > 0 &&
      !formatSet.has(ev.event_format as EventFormat)
    ) {
      continue;
    }
    // Тарифы с известной ценой в пределах общего бюджета и нужной роли
    const hasMatchingTariff = ev.tariffs.some((t) => {
      if (t.price === null || t.price === undefined) return false;
      if (t.price > profile.total_budget_max * 1.1) return false;
      if (roleSet.size > 0 && !roleSet.has(t.participation_role)) return false;
      return true;
    });
    if (!hasMatchingTariff) continue;

    // Если заданы тематики, проверяем мягкое совпадение по темам / названию / описанию
    if (themeNeedles.length > 0) {
      const haystack = `${ev.canonical_title} ${ev.summary} ${ev.themes.join(" ")}`.toLowerCase();
      if (!themeNeedles.some((needle) => haystack.includes(needle))) continue;
    }

    count += 1;
  }
  return count;
}

interface ExtractedProfilePanelProps {
  editableProfile: ClientQueryExtracted;
  hasMatchResult: boolean;
  isMatching: boolean;
  onUpdateProfile: (
    updater: (prev: ClientQueryExtracted) => ClientQueryExtracted
  ) => void;
  onRunMatchWithParams: () => void;
}

/**
 * Пульт быстрой сборки КП по параметрам:
 * - Ступенчатый ползунок бюджета + якоря + точный ввод ₽
 * - 1-клик счётчик площадок (1–5), роли участия + условные мин. докладов
 * - Горизонт календаря (Любой / 30д / Квартал / Полгода / Год) + точные даты
 * - Топ-города + стеклянный поиск городов + онлайн
 * - Топ-тематики + стеклянный поиск тематик
 * - Сворачиваемый блок «Доп. условия» (форматы + фокус запроса)
 * - Живой индикатор охвата базы перед запуском подбора
 */
export function ExtractedProfilePanel({
  editableProfile,
  hasMatchResult,
  isMatching,
  onUpdateProfile,
  onRunMatchWithParams,
}: ExtractedProfilePanelProps) {
  const { data: catalogData } = useManagerEventsCatalog(true);
  const catalogEvents = React.useMemo(
    () => catalogData?.events ?? [],
    [catalogData?.events]
  );

  const [showExactDates, setShowExactDates] = React.useState(false);
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [budgetDraft, setBudgetDraft] = React.useState(() =>
    formatNumberCompact(editableProfile.total_budget_max)
  );
  const [isBudgetFocused, setIsBudgetFocused] = React.useState(false);

  React.useEffect(() => {
    if (!isBudgetFocused) {
      setBudgetDraft(formatNumberCompact(editableProfile.total_budget_max));
    }
  }, [editableProfile.total_budget_max, isBudgetFocused]);

  // Автооткрытие точных дат, если у клиента кастомный диапазон дат
  const activeHorizon = detectHorizonKey(
    editableProfile.date_from,
    editableProfile.date_to
  );

  const catalogCityOptions = React.useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const ev of catalogEvents) {
      if (ev.city) {
        counts.set(ev.city, (counts.get(ev.city) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([city, count]) => ({ value: city, label: city, count }))
      .sort((a, b) => (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label));
  }, [catalogEvents]);

  const catalogThemeOptions = React.useMemo<MultiSelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const ev of catalogEvents) {
      for (const t of ev.themes) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([theme, count]) => ({ value: theme, label: theme, count }))
      .sort((a, b) => (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label));
  }, [catalogEvents]);

  const quickCities = React.useMemo(() => {
    const top = catalogCityOptions.slice(0, 3).map((o) => o.value);
    const defaults =
      top.length > 0 ? top : ["Москва", "Санкт-Петербург", "Екатеринбург"];
    const extraSelected = editableProfile.cities.filter(
      (c) => !defaults.includes(c)
    );
    return [...defaults, ...extraSelected];
  }, [catalogCityOptions, editableProfile.cities]);

  const quickThemes = React.useMemo(() => {
    const top = catalogThemeOptions.slice(0, 6).map((o) => o.value);
    const defaults =
      top.length > 0
        ? top
        : ["КРТ", "ИЖС", "BIM", "Девелопмент", "Архитектура", "Финансирование"];
    const extraSelected = editableProfile.themes_keywords.filter(
      (t) => !defaults.includes(t)
    );
    return [...defaults, ...extraSelected];
  }, [catalogThemeOptions, editableProfile.themes_keywords]);

  const estimatedReach = React.useMemo(
    () =>
      catalogEvents.length > 0
        ? estimateCatalogReach(catalogEvents, editableProfile)
        : null,
    [catalogEvents, editableProfile]
  );

  const sliderIndex = findNearestBudgetStepIndex(
    editableProfile.total_budget_max
  );
  const sliderPct = (sliderIndex / (BUDGET_STEPS.length - 1)) * 100;

  const isSpeakerActive = editableProfile.required_roles.includes("speaker");
  const isBudgetInvalid =
    !Number.isFinite(editableProfile.total_budget_max) ||
    editableProfile.total_budget_max <= 0;
  const isDateRangeInvalid = Boolean(
    editableProfile.date_from &&
      editableProfile.date_to &&
      editableProfile.date_to < editableProfile.date_from
  );

  const handleSetBudget = (amount: number) => {
    onUpdateProfile((prev) => ({
      ...prev,
      total_budget_max: amount,
      budget_is_assumed: false,
      profile_source: "manual",
    }));
  };

  const handleToggleRole = (role: ParticipationRole) => {
    const exists = editableProfile.required_roles.includes(role);
    const nextRoles = exists
      ? editableProfile.required_roles.filter((r) => r !== role)
      : [...editableProfile.required_roles, role];
    const safeRoles: ParticipationRole[] =
      nextRoles.length > 0 ? nextRoles : ["delegate"];

    onUpdateProfile((prev) => ({
      ...prev,
      required_roles: safeRoles,
      min_speaker_events:
        role === "speaker" && !exists && prev.min_speaker_events === 0
          ? 1
          : role === "speaker" && exists
            ? 0
            : prev.min_speaker_events,
      profile_source: "manual",
    }));
  };

  const handleToggleCity = (city: string) => {
    onUpdateProfile((prev) => ({
      ...prev,
      cities: prev.cities.includes(city)
        ? prev.cities.filter((c) => c !== city)
        : [...prev.cities, city],
      profile_source: "manual",
    }));
  };

  const handleToggleTheme = (theme: string) => {
    onUpdateProfile((prev) => ({
      ...prev,
      themes_keywords: prev.themes_keywords.includes(theme)
        ? prev.themes_keywords.filter((t) => t !== theme)
        : [...prev.themes_keywords, theme],
      profile_source: "manual",
    }));
  };

  const handleToggleFormat = (fmt: EventFormat) => {
    onUpdateProfile((prev) => ({
      ...prev,
      preferred_formats: prev.preferred_formats.includes(fmt)
        ? prev.preferred_formats.filter((f) => f !== fmt)
        : [...prev.preferred_formats, fmt],
      profile_source: "manual",
    }));
  };

  const handleSelectHorizon = (days: number | null) => {
    if (days === null) {
      onUpdateProfile((prev) => ({
        ...prev,
        date_from: null,
        date_to: null,
        profile_source: "manual",
      }));
      return;
    }
    const { from, to } = addDaysIso(days);
    onUpdateProfile((prev) => ({
      ...prev,
      date_from: from,
      date_to: to,
      profile_source: "manual",
    }));
  };

  const handleSubmitParams = () => {
    if (isBudgetInvalid) {
      toast.error("Укажите бюджет больше 0 ₽ перед подбором пакета.");
      return;
    }
    if (isDateRangeInvalid) {
      toast.error("Дата окончания периода не может быть раньше даты начала.");
      return;
    }
    onRunMatchWithParams();
  };

  const advancedCount =
    editableProfile.preferred_formats.length +
    (editableProfile.semantic_search_query &&
    editableProfile.semantic_search_query !== "отраслевые деловые мероприятия"
      ? 1
      : 0);

  return (
    <div className="p-4 sm:p-5 space-y-5 text-xs">
      {/* Строка 1: Ступенчатый бюджет (8) + Кол-во площадок (4) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="space-y-2.5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor="qb-budget-input"
                className="font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                Бюджет на оргвзносы
              </label>
              {editableProfile.budget_is_assumed && (
                <span style={{ color: "var(--ink-muted)" }}>· ориентир</span>
              )}
            </div>

            <div className="relative flex items-center">
              <input
                id="qb-budget-input"
                name="total_budget_max"
                type="text"
                inputMode="numeric"
                value={budgetDraft}
                onFocus={() => setIsBudgetFocused(true)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "");
                  setBudgetDraft(digits ? formatNumberCompact(Number(digits)) : "");
                  const parsed = digits ? Math.min(20_000_000, Number(digits)) : 0;
                  handleSetBudget(parsed);
                }}
                onBlur={() => {
                  setIsBudgetFocused(false);
                  const safeVal =
                    editableProfile.total_budget_max > 0
                      ? editableProfile.total_budget_max
                      : 10_000;
                  if (safeVal !== editableProfile.total_budget_max) {
                    handleSetBudget(safeVal);
                  }
                  setBudgetDraft(formatNumberCompact(safeVal));
                }}
                aria-invalid={isBudgetInvalid}
                className="ex-input h-8 w-36 pl-3 pr-7 text-right text-sm font-semibold tabular-nums"
                style={
                  isBudgetInvalid
                    ? { borderColor: "var(--dot-danger)" }
                    : undefined
                }
              />
              <span
                className="pointer-events-none absolute right-2.5 text-xs font-medium"
                style={{ color: "var(--ink-muted)" }}
              >
                ₽
              </span>
            </div>
          </div>

          <div className="pt-1">
            <input
              type="range"
              min={0}
              max={BUDGET_STEPS.length - 1}
              step={1}
              value={sliderIndex}
              aria-label="Бюджет на организационные взносы"
              onChange={(e) => {
                const nextBudget =
                  BUDGET_STEPS[Number(e.target.value)] ?? 300_000;
                handleSetBudget(nextBudget);
              }}
              className="ex-budget-slider"
              style={{
                background: `linear-gradient(to right, var(--cta-bg) 0%, var(--cta-bg) ${sliderPct}%, var(--bg-well) ${sliderPct}%, var(--bg-well) 100%)`,
              }}
            />

            <div
              className="mt-2 flex items-center justify-between gap-1 text-xs tabular-nums"
              style={{ color: "var(--ink-muted)" }}
            >
              {BUDGET_ANCHORS.map((anchor) => {
                const isExact = editableProfile.total_budget_max === anchor.value;
                return (
                  <button
                    key={anchor.value}
                    type="button"
                    onClick={() => handleSetBudget(anchor.value)}
                    className="cursor-pointer transition-colors hover:underline underline-offset-2"
                    style={{
                      color: isExact ? "var(--ink-primary)" : "var(--ink-muted)",
                      fontWeight: isExact ? 600 : 400,
                    }}
                  >
                    {anchor.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isBudgetInvalid && (
            <p
              className="flex items-center gap-1.5 text-xs"
              style={{ color: "var(--dot-danger)" }}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Укажите сумму больше 0 ₽</span>
            </p>
          )}
        </div>

        {/* Количество площадок в пакете */}
        <div className="space-y-2.5 lg:col-span-4">
          <div
            className="font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Площадок в пакете
          </div>
          <div
            className="grid grid-cols-5 gap-1 rounded-[7px] p-1"
            style={{ backgroundColor: "var(--bg-well)" }}
          >
            {[1, 2, 3, 4, 5].map((count) => {
              const isSelected = editableProfile.target_events_count === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() =>
                    onUpdateProfile((prev) => ({
                      ...prev,
                      target_events_count: count,
                      profile_source: "manual",
                    }))
                  }
                  className="ex-focus-ring rounded-[5px] py-1.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer"
                  style={
                    isSelected
                      ? {
                          backgroundColor: "var(--bg-surface)",
                          color: "var(--ink-primary)",
                          boxShadow: "var(--shadow-control)",
                        }
                      : {
                          backgroundColor: "transparent",
                          color: "var(--ink-muted)",
                        }
                  }
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        className="border-t"
        style={{ borderColor: "var(--border-hairline)" }}
      />

      {/* Строка 2: Роли участия (5) + Горизонт календаря (7) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="lg:col-span-5">
          <div className="space-y-2">
            <div
              className="font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              Роли участия
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_ROLES.map((role) => {
                const active = editableProfile.required_roles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    data-active={active}
                    onClick={() => handleToggleRole(role)}
                    className="ex-chip-toggle ex-focus-ring px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    {ROLE_BADGE_LABELS[role]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ex-acc" data-open={isSpeakerActive}>
            <div className="ex-acc-inner">
              <div className="pt-2.5 flex flex-wrap items-center gap-2.5">
                <span style={{ color: "var(--ink-muted)" }}>
                  Мин. докладов:
                </span>
                <div
                  className="inline-flex gap-0.5 rounded-[6px] p-0.5"
                  style={{ backgroundColor: "var(--bg-well)" }}
                >
                  {[
                    { value: 0, label: "Любое" },
                    { value: 1, label: "1" },
                    { value: 2, label: "2" },
                    { value: 3, label: "3" },
                  ].map((opt) => {
                    const on = editableProfile.min_speaker_events === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          onUpdateProfile((prev) => ({
                            ...prev,
                            min_speaker_events: opt.value,
                            profile_source: "manual",
                          }))
                        }
                        className="rounded-[5px] px-2 py-0.5 text-xs font-medium tabular-nums cursor-pointer"
                        style={
                          on
                            ? {
                                backgroundColor: "var(--bg-surface)",
                                color: "var(--ink-primary)",
                                boxShadow: "var(--shadow-control)",
                              }
                            : {
                                backgroundColor: "transparent",
                                color: "var(--ink-muted)",
                              }
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                Горизонт календаря
              </span>
              <button
                type="button"
                onClick={() => setShowExactDates((prev) => !prev)}
                className="ex-btn-ghost inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium cursor-pointer"
              >
                <span>Точные даты</span>
                <ChevronDown
                  className={cn(
                    "h-3 w-3 transition-transform duration-200",
                    (showExactDates || activeHorizon === "custom") && "rotate-180"
                  )}
                />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {HORIZON_PRESETS.map((preset) => {
                const active = activeHorizon === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    data-active={active}
                    onClick={() => handleSelectHorizon(preset.days)}
                    className="ex-chip-toggle ex-focus-ring px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="ex-acc"
            data-open={showExactDates || activeHorizon === "custom"}
          >
            <div className="ex-acc-inner">
              <div className="pt-2.5 flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="profile-date-from"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    С:
                  </label>
                  <DateInput
                    id="profile-date-from"
                    name="date_from"
                    value={editableProfile.date_from || ""}
                    onChange={(val) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        date_from: val || null,
                        profile_source: "manual",
                      }))
                    }
                    ariaLabel="Дата начала периода"
                    ariaInvalid={isDateRangeInvalid}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="profile-date-to"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    По:
                  </label>
                  <DateInput
                    id="profile-date-to"
                    name="date_to"
                    value={editableProfile.date_to || ""}
                    onChange={(val) =>
                      onUpdateProfile((prev) => ({
                        ...prev,
                        date_to: val || null,
                        profile_source: "manual",
                      }))
                    }
                    ariaLabel="Дата окончания периода"
                    ariaInvalid={isDateRangeInvalid}
                  />
                </div>
              </div>
              {isDateRangeInvalid && (
                <p
                  className="mt-1.5 flex items-center gap-1 text-xs"
                  style={{ color: "var(--dot-danger)" }}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Дата «По» раньше даты «С»</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div
        className="border-t"
        style={{ borderColor: "var(--border-hairline)" }}
      />

      {/* Строка 3: География (6) + Тематики (6) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="space-y-2 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              География
            </span>
            <label
              htmlFor="profile-include-online"
              className="inline-flex items-center gap-1.5 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              <input
                id="profile-include-online"
                name="include_online"
                type="checkbox"
                checked={editableProfile.include_online}
                onChange={(e) =>
                  onUpdateProfile((prev) => ({
                    ...prev,
                    include_online: e.target.checked,
                    profile_source: "manual",
                  }))
                }
                className="h-3.5 w-3.5"
                style={{ accentColor: "var(--cta-bg)" }}
              />
              <span>Включать онлайн</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {quickCities.map((city) => {
              const active = editableProfile.cities.includes(city);
              return (
                <button
                  key={city}
                  type="button"
                  data-active={active}
                  onClick={() => handleToggleCity(city)}
                  className="ex-chip-toggle ex-focus-ring px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {city === "Санкт-Петербург" ? "СПб" : city}
                </button>
              );
            })}

            <SearchableMultiSelectPopover
              label="Города"
              placeholder="Поиск города или ввод своего…"
              options={catalogCityOptions}
              selectedValues={editableProfile.cities}
              onChange={(cities) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  cities,
                  profile_source: "manual",
                }))
              }
              allowCustomCreation
              align="left"
              popoverWidthClass="w-72 sm:w-80"
              renderTriggerContent={({ isOpen }) => (
                <button
                  type="button"
                  className="ex-control ex-focus-ring px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                  style={{
                    color: isOpen
                      ? "var(--ink-primary)"
                      : "var(--ink-secondary)",
                    borderColor: isOpen ? "var(--accent)" : undefined,
                  }}
                >
                  + Город
                </button>
              )}
            />
          </div>
        </div>

        <div className="space-y-2 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              Тематики
            </span>
            <span style={{ color: "var(--ink-muted)" }}>
              {editableProfile.themes_keywords.length > 0
                ? `${editableProfile.themes_keywords.length} выбрано`
                : "Любые темы"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {quickThemes.map((theme) => {
              const active = editableProfile.themes_keywords.includes(theme);
              return (
                <button
                  key={theme}
                  type="button"
                  data-active={active}
                  onClick={() => handleToggleTheme(theme)}
                  className="ex-chip-toggle ex-focus-ring px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {theme}
                </button>
              );
            })}

            <SearchableMultiSelectPopover
              label="Тематики"
              placeholder="Поиск темы или ввод своей…"
              options={catalogThemeOptions}
              selectedValues={editableProfile.themes_keywords}
              onChange={(themes_keywords) =>
                onUpdateProfile((prev) => ({
                  ...prev,
                  themes_keywords,
                  profile_source: "manual",
                }))
              }
              allowCustomCreation
              align="right"
              popoverWidthClass="w-72 sm:w-80"
              renderTriggerContent={({ isOpen }) => (
                <button
                  type="button"
                  className="ex-control ex-focus-ring px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                  style={{
                    color: isOpen
                      ? "var(--ink-primary)"
                      : "var(--ink-secondary)",
                    borderColor: isOpen ? "var(--accent)" : undefined,
                  }}
                >
                  + Ещё
                </button>
              )}
            />
          </div>
        </div>
      </div>

      {/* Сворачиваемый блок «Дополнительные условия» (форматы + семантическая цель) */}
      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          aria-expanded={showAdvanced}
          className="ex-btn-ghost inline-flex items-center gap-1.5 px-2 py-1 -ml-2 text-xs font-medium cursor-pointer"
        >
          <span>
            Дополнительные условия
            {advancedCount > 0 ? ` (${advancedCount})` : ""}
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 transition-transform duration-200",
              showAdvanced && "rotate-180"
            )}
            style={{ color: "var(--ink-muted)" }}
          />
        </button>

        <div className="ex-acc" data-open={showAdvanced}>
          <div className="ex-acc-inner">
            <div
              className="mt-2.5 grid grid-cols-1 gap-4 border-t pt-3.5 lg:grid-cols-12"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div className="space-y-2 lg:col-span-7">
                <div
                  className="font-medium"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Предпочтительные форматы
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_EVENT_FORMATS.map((fmt) => {
                    const active =
                      editableProfile.preferred_formats.includes(fmt);
                    return (
                      <button
                        key={fmt}
                        type="button"
                        data-active={active}
                        onClick={() => handleToggleFormat(fmt)}
                        className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        {FORMAT_LABELS[fmt] || fmt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 lg:col-span-5">
                <label
                  htmlFor="qb-semantic-query"
                  className="block font-medium"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Уточнение фокуса подбора (опционально)
                </label>
                <textarea
                  id="qb-semantic-query"
                  rows={3}
                  value={editableProfile.semantic_search_query}
                  onChange={(e) =>
                    onUpdateProfile((prev) => ({
                      ...prev,
                      semantic_search_query: e.target.value,
                      profile_source: "manual",
                    }))
                  }
                  placeholder="Уточните аудиторию, цели или темы для подбора…"
                  className="ex-input w-full p-2.5 text-xs leading-relaxed scrollbar-thin"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Нижняя панель: живой охват базы + CTA подбора */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-t pt-3.5"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
          {estimatedReach !== null &&
            (estimatedReach === 0 ? (
              <span
                className="inline-flex items-center gap-2 font-medium"
                style={{ color: "var(--dot-warning)" }}
              >
                <StatusDot tone="warning" />
                <span>0 площадок в базе — расширьте условия</span>
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-2 font-medium"
                style={{ color: "var(--ink-secondary)" }}
              >
                <StatusDot tone="success" />
                <span>
                  Подходит{" "}
                  <strong style={{ color: "var(--ink-primary)" }}>
                    ~{estimatedReach} площ.
                  </strong>{" "}
                  в базе
                </span>
              </span>
            ))}
        </div>

        <button
          type="button"
          disabled={isMatching}
          onClick={handleSubmitParams}
          className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center gap-2 px-4 text-xs font-semibold cursor-pointer disabled:opacity-45"
        >
          <span>
            {isMatching
              ? "Подбираем пакет…"
              : hasMatchResult
                ? "Пересобрать пакет"
                : "Подобрать пакет"}
          </span>
          {!isMatching && <span>→</span>}
        </button>
      </div>
    </div>
  );
}
