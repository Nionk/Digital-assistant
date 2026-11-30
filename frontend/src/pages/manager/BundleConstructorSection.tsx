import * as React from "react";
import { Check, ChevronDown, Compass, Edit3, Plus } from "lucide-react";
import type { PrimaryBundleOut } from "@/api/types";
import type {
  ComputedBundleItem,
  ComputedFinancialSummary,
} from "@/store/useManagerStore";
import { CalendarTimeline } from "@/components/ui/calendar-timeline";
import { CustomSelect } from "@/components/ui/custom-select";
import { StatusDot } from "@/components/ui/status-dot";
import {
  FORMAT_LABELS,
  ROLE_BADGE_LABELS,
  formatEventCountdown,
  formatEventDateUnified,
  formatRub,
} from "@/lib/formatters";
import { humanizeMissingDataWarnings } from "@/lib/warnings";
import { cn } from "@/lib/utils";

interface BundleConstructorSectionProps {
  primaryBundle: PrimaryBundleOut | null;
  summary: ComputedFinancialSummary;
  onToggleEventIncluded: (eventId: number) => void;
  onChangeEventTariff: (eventId: number, tariffId: number) => void;
  onUpdateEventRationale: (eventId: number, rationale: string) => void;
  onOpenEventDetails?: (eventId: number) => void;
}

export function BundleConstructorSection({
  primaryBundle,
  summary,
  onToggleEventIncluded,
  onChangeEventTariff,
  onUpdateEventRationale,
  onOpenEventDetails,
}: BundleConstructorSectionProps) {
  const mainRows = summary.rows.filter((r) => !r.isAlternative);
  const alternativeRows = summary.rows.filter((r) => r.isAlternative);

  const timelineItems = summary.includedRows.map((r) => ({
    event_id: r.item.event_id,
    canonical_title: r.item.canonical_title,
    start_date: r.item.start_date,
    end_date: r.item.end_date,
    is_online: r.item.is_online,
    city: r.item.city,
  }));

  if (mainRows.length === 0 && alternativeRows.length === 0) {
    return (
      <section className="ex-sheet p-8 text-center">
        <Compass
          className="mx-auto h-7 w-7"
          style={{ color: "var(--ink-muted)" }}
          strokeWidth={1.5}
        />
        <h3
          className="mt-3 text-sm font-semibold"
          style={{ color: "var(--ink-primary)" }}
        >
          Подходящих мероприятий не найдено
        </h3>
        <p
          className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed"
          style={{ color: "var(--ink-muted)" }}
        >
          По заданным критериям (город, период, формат, бюджет) в базе агентства
          нет активных площадок с известной стоимостью. Скорректируйте параметры
          выше или дополните цены во вкладке «База площадок».
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {/* Заголовок секции без нумерации 02 */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2
            className="text-sm font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Рекомендованный пакет
          </h2>
          {primaryBundle?.bundle_title && (
            <p
              className="mt-0.5 text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              {primaryBundle.bundle_title}
            </p>
          )}
        </div>

        {primaryBundle && (
          <div
            className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums"
            style={{ color: "var(--ink-secondary)" }}
          >
            <span>
              Базовый состав:{" "}
              <strong style={{ color: "var(--ink-primary)" }}>
                {primaryBundle.items.length} площ.
              </strong>{" "}
              ·{" "}
              <strong style={{ color: "var(--ink-primary)" }}>
                {formatRub(primaryBundle.total_price)}
              </strong>
            </span>
            {primaryBundle.is_over_budget_tolerance && (
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{ color: "var(--dot-warning)" }}
              >
                <StatusDot tone="warning" size="sm" />
                <span>Допуск +10%</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Хронологическая шкала без пересечений */}
      <CalendarTimeline items={timelineItems} />

      {/* Основные площадки пакета в едином листе */}
      {mainRows.length > 0 && (
        <div
          className="ex-sheet divide-y"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {mainRows.map((row) => (
            <EventBuilderRow
              key={row.item.event_id}
              row={row}
              onToggleIncluded={() => onToggleEventIncluded(row.item.event_id)}
              onChangeTariff={(tariffId) =>
                onChangeEventTariff(row.item.event_id, tariffId)
              }
              onUpdateRationale={(text) =>
                onUpdateEventRationale(row.item.event_id, text)
              }
              onOpenDetails={
                onOpenEventDetails
                  ? () => onOpenEventDetails(row.item.event_id)
                  : undefined
              }
            />
          ))}
        </div>
      )}

      {/* Дополнительные предложения для замены или расширения */}
      {alternativeRows.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-baseline justify-between gap-2 px-0.5 text-xs">
            <span
              className="font-semibold"
              style={{ color: "var(--ink-secondary)" }}
            >
              Дополнительные предложения для замены или расширения
            </span>
            <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
              {alternativeRows.length}
            </span>
          </div>

          <div
            className="ex-sheet divide-y"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {alternativeRows.map((row) => (
              <EventBuilderRow
                key={row.item.event_id}
                row={row}
                onToggleIncluded={() =>
                  onToggleEventIncluded(row.item.event_id)
                }
                onChangeTariff={(tariffId) =>
                  onChangeEventTariff(row.item.event_id, tariffId)
                }
                onUpdateRationale={(text) =>
                  onUpdateEventRationale(row.item.event_id, text)
                }
                onOpenDetails={
                  onOpenEventDetails
                    ? () => onOpenEventDetails(row.item.event_id)
                    : undefined
                }
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

interface EventBuilderRowProps {
  row: ComputedBundleItem;
  onToggleIncluded: () => void;
  onChangeTariff: (tariffId: number) => void;
  onUpdateRationale: (rationale: string) => void;
  onOpenDetails?: () => void;
}

function EventBuilderRow({
  row,
  onToggleIncluded,
  onChangeTariff,
  onUpdateRationale,
  onOpenDetails,
}: EventBuilderRowProps) {
  const [isEditingRationale, setIsEditingRationale] = React.useState(false);
  const [isWarningsExpanded, setIsWarningsExpanded] = React.useState(false);
  const { item, isIncluded, selectedTariff, rationale, isAlternative } = row;

  const humanizedWarnings = React.useMemo(
    () => humanizeMissingDataWarnings(item.missing_data_warnings),
    [item.missing_data_warnings]
  );

  const dateLine = formatEventDateUnified(item.start_date, item.end_date);
  const { durationText } = formatEventCountdown(item.start_date, item.end_date);
  const formatName = FORMAT_LABELS[item.event_format] || item.event_format;
  const locationLabel = item.is_online ? "Онлайн" : item.city || "Россия";
  const isFreeTariff = selectedTariff.price === 0;

  return (
    <div
      className="p-4 flex flex-col gap-4 lg:flex-row lg:items-stretch transition-opacity duration-150"
      style={{
        borderColor: "var(--border-hairline)",
        opacity: isIncluded ? 1 : 0.56,
      }}
    >
      {/* Левая часть: центрированный чекбокс + центрированная колонка дат + тело */}
      <div className="flex flex-1 items-stretch gap-3.5 min-w-0">
        <button
          type="button"
          onClick={onToggleIncluded}
          aria-pressed={isIncluded}
          title={
            isIncluded
              ? "Включено в подборку клиента"
              : "Включить мероприятие в подборку"
          }
          className="ex-focus-ring self-center flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer"
          style={
            isIncluded
              ? {
                  backgroundColor: "var(--cta-bg)",
                  color: "var(--cta-fg)",
                  borderColor: "var(--cta-bg)",
                }
              : {
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-strong)",
                }
          }
        >
          {isIncluded && <Check className="h-3 w-3 stroke-[3]" />}
        </button>

        {/* Вертикально центрированная колонка дат с деликатной линией на всю высоту */}
        <div
          className="flex w-[104px] shrink-0 flex-col justify-center border-r pr-3.5 tabular-nums"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div
            className="text-xs font-semibold leading-snug"
            style={{ color: "var(--ink-primary)" }}
          >
            {dateLine}
          </div>
          <div
            className="mt-0.5 text-xs"
            style={{ color: "var(--ink-muted)" }}
          >
            {durationText}
          </div>
        </div>

        {/* Основная информация */}
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div
            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs"
            style={{ color: "var(--ink-muted)" }}
          >
            <span>
              {formatName} · {locationLabel}
              {item.venue ? ` · ${item.venue}` : ""}
            </span>
            {isFreeTariff && (
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: "var(--dot-success)" }}
              >
                <StatusDot tone="success" size="sm" />
                <span>Бесплатно</span>
              </span>
            )}
            {item.data_status === "needs_enrichment" && (
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: "var(--dot-warning)" }}
                title={
                  humanizedWarnings.join(" • ") ||
                  "В карточке не хватает части данных"
                }
              >
                <StatusDot tone="warning" size="sm" />
                <span>Нужны данные</span>
              </span>
            )}
          </div>

          <div className="mt-1">
            <button
              type="button"
              onClick={onOpenDetails}
              disabled={!onOpenDetails}
              title={
                onOpenDetails ? "Открыть карточку мероприятия" : undefined
              }
              className={cn(
                "group/title inline-flex items-baseline gap-1.5 text-left text-sm font-semibold leading-snug transition-colors duration-150",
                onOpenDetails &&
                  "hover:text-[var(--accent)] hover:underline underline-offset-2 cursor-pointer"
              )}
              style={{ color: "var(--ink-primary)" }}
            >
              <span>{item.canonical_title}</span>
              {onOpenDetails && (
                <span
                  aria-hidden="true"
                  className="text-xs opacity-0 transition-opacity duration-150 group-hover/title:opacity-100"
                  style={{ color: "var(--accent)" }}
                >
                  →
                </span>
              )}
            </button>
          </div>

          {item.themes.length > 0 && (
            <p
              className="mt-0.5 truncate text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              {item.themes.join(" · ")}
            </p>
          )}

          {humanizedWarnings.length > 0 && (
            <div className="mt-1.5">
              <button
                type="button"
                onClick={() => setIsWarningsExpanded((p) => !p)}
                className="inline-flex max-w-full items-center gap-1.5 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: "var(--dot-warning)" }}
              >
                <StatusDot tone="warning" size="sm" />
                <span className="shrink-0">
                  Замечания ({humanizedWarnings.length})
                </span>
                <span
                  className="truncate font-normal"
                  style={{ color: "var(--ink-muted)" }}
                >
                  · {humanizedWarnings[0]}
                </span>
                <ChevronDown
                  className={cn(
                    "h-3 w-3 shrink-0 transition-transform duration-150",
                    isWarningsExpanded && "rotate-180"
                  )}
                />
              </button>
              <div className="ex-acc" data-open={isWarningsExpanded}>
                <div className="ex-acc-inner">
                  <ul
                    className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {humanizedWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Аргументы выбора площадки (инлайн-редактирование по клику) */}
          <div className="mt-2">
            {isEditingRationale ? (
              <div className="space-y-1.5">
                <textarea
                  id={`bundle-rationale-${item.event_id}`}
                  name={`rationale_${item.event_id}`}
                  aria-label={`Аргументы выбора площадки ${item.canonical_title}`}
                  rows={2}
                  value={rationale}
                  onChange={(e) => onUpdateRationale(e.target.value)}
                  className="ex-input w-full p-2 text-xs leading-relaxed"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsEditingRationale(false)}
                    className="ex-control px-2.5 py-0.5 text-xs font-medium cursor-pointer"
                  >
                    Готово
                  </button>
                </div>
              </div>
            ) : (
              <div className="group/rat flex items-start justify-between gap-2">
                <p
                  onClick={() => setIsEditingRationale(true)}
                  className="cursor-pointer text-xs leading-relaxed"
                  style={{ color: "var(--ink-secondary)" }}
                  title="Нажмите, чтобы отредактировать аргументацию для клиента"
                >
                  {rationale}
                </p>
                <button
                  type="button"
                  onClick={() => setIsEditingRationale(true)}
                  aria-label="Редактировать аргументацию"
                  title="Редактировать аргументацию"
                  className="ex-btn-ghost shrink-0 p-1 opacity-0 group-hover/rat:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Правая колонка: тариф участия (без рамки на роли и с чистым стеклянным CustomSelect) */}
      <div
        className="flex shrink-0 flex-col justify-center gap-2 border-t pt-3 lg:w-64 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span style={{ color: "var(--ink-muted)" }}>Тариф участия</span>
          <span
            className="font-medium"
            style={{ color: "var(--ink-primary)" }}
          >
            {ROLE_BADGE_LABELS[selectedTariff.participation_role]}
          </span>
        </div>

        <CustomSelect
          value={selectedTariff.tariff_id}
          onChange={(newId) => onChangeTariff(Number(newId))}
          align="right"
          options={item.available_tariffs.map((t) => ({
            value: t.tariff_id,
            label: t.tariff_name,
            subLabel: formatRub(t.price),
          }))}
          className="w-full"
          buttonClassName="h-8 w-full"
          menuClassName="min-w-[270px]"
        />

        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          <span
            className="text-sm font-bold"
            style={{
              color: isFreeTariff
                ? "var(--dot-success)"
                : "var(--ink-primary)",
            }}
          >
            {formatRub(selectedTariff.price)}
          </span>
          <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
            {isFreeTariff
              ? "Без взноса"
              : selectedTariff.is_vat_included
                ? "с НДС"
                : "Базовый тариф"}
          </span>
        </div>

        {selectedTariff.included_benefits && (
          <p
            className="truncate text-xs"
            style={{ color: "var(--ink-muted)" }}
            title={selectedTariff.included_benefits}
          >
            {selectedTariff.included_benefits}
          </p>
        )}

        {isAlternative && (
          <button
            type="button"
            onClick={onToggleIncluded}
            aria-pressed={isIncluded}
            className={cn(
              "ex-focus-ring mt-0.5 inline-flex h-8 w-full items-center justify-center gap-1.5 text-xs font-medium cursor-pointer",
              isIncluded ? "ex-control" : "ex-action-soft"
            )}
          >
            {isIncluded ? (
              <>
                <StatusDot tone="success" size="sm" />
                <span>Включено в КП</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Включить в КП</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
