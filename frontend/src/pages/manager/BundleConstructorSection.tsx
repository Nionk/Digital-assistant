import * as React from "react";
import {
  MapPin,
  Globe,
  Check,
  Plus,
  Compass,
  Edit3,
  Building,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
} from "lucide-react";
import type { PrimaryBundleOut } from "@/api/types";
import type {
  ComputedBundleItem,
  ComputedFinancialSummary,
} from "@/store/useManagerStore";
import { CalendarTimeline } from "@/components/ui/calendar-timeline";
import { Badge } from "@/components/ui/badge";
import { CustomSelect } from "@/components/ui/custom-select";
import {
  FORMAT_LABELS,
  ROLE_BADGE_LABELS,
  formatCalendarBadge,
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
      <section className="rounded-[12px] border border-[#21262F] bg-[#0E1116] p-8 text-center shadow-sm">
        <Compass className="mx-auto h-9 w-9 text-[#E5C378]" strokeWidth={1.5} />
        <h3 className="mt-3 font-serif italic text-sm font-semibold text-[#E5C378]">
          Подходящих мероприятий не найдено
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#8E95A0]">
          По заданным критериям (город, период дат, формат, бюджет) в базе знаний
          агентства нет активных площадок с известной стоимостью. Скорректируйте
          параметры отбора в блоке выше или дополните цены во вкладке «База
          площадок».
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {/* Шапка секции 02: Рекомендованный пакет и выбор тарифов */}
      <div className="rounded-[12px] border border-[#262D35] bg-[#161B22] p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="font-serif italic font-bold text-lg text-[#E5C378] select-none leading-none">
              02
            </span>
            <h2 className="font-serif italic text-[17px] sm:text-[18px] font-semibold tracking-tight text-[#E5C378] leading-snug">
              Рекомендованный пакет и выбор тарифов
            </h2>
          </div>

          {primaryBundle && (
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span className="font-serif italic text-[11px] text-[#8E95A0]">
                Базовый пакет:{" "}
                <strong className="font-sans not-italic font-bold text-white">
                  {primaryBundle.items.length} площ.
                </strong>
              </span>
              <span className="text-[#3A4553]">·</span>
              <span className="font-semibold text-white">
                {formatRub(primaryBundle.total_price)}
              </span>
              {primaryBundle.is_over_budget_tolerance && (
                <Badge
                  variant="ebAmber"
                  asSlanted={false}
                  className="text-[11px]"
                >
                  Допуск +10%
                </Badge>
              )}
            </div>
          )}
        </div>

        {primaryBundle?.bundle_title && (
          <p className="mt-1.5 text-xs text-[#8E95A0]">
            {primaryBundle.bundle_title}
          </p>
        )}
      </div>

      {/* Визуальная шкала «Календарь без пересечений по срокам» */}
      <CalendarTimeline items={timelineItems} />

      {/* Горизонтальные строки мероприятий базового пакета */}
      {mainRows.length > 0 && (
        <div className="space-y-2.5">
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
        <div className="rounded-[12px] border border-[#262D35] bg-[#161B22] p-3.5 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#21262F] pb-2">
            <div className="flex items-center gap-2">
              <span
                className="text-xs not-italic leading-none text-[#E5C378] select-none shrink-0"
                aria-hidden="true"
              >
                ✦
              </span>
              <span className="font-serif italic text-xs font-semibold tracking-wide text-[#E5C378]">
                Дополнительные предложения для замены или расширения
              </span>
            </div>
            <Badge
              variant="darkSubtle"
              asSlanted={false}
              className="text-[11px] tabular-nums"
            >
              {alternativeRows.length}
            </Badge>
          </div>

          <div className="space-y-2">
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
  const cal = formatCalendarBadge(item.start_date, item.end_date);
  const formatName = FORMAT_LABELS[item.event_format] || item.event_format;
  const locationLabel = item.is_online ? "Онлайн" : item.city || "Россия";
  const isFreeTariff = selectedTariff.price === 0;

  return (
    <div
      className={cn(
        "rounded-[8px] border p-3.5 transition-all duration-200 ease-in-out hover:border-[#3A4553]",
        isAlternative
          ? isIncluded
            ? "border-[#7C5A20] bg-[#1A1E24] shadow-[0_0_12px_rgba(229,195,120,0.08)] text-white opacity-100"
            : "border-[#1D232A] bg-[#101317] text-[#9CA3AF] opacity-85 hover:opacity-100 hover:border-[#3A4553]"
          : isIncluded
            ? "border-[#262C35] bg-[#1A1E24] shadow-sm text-white"
            : "border-[#21262F] bg-[#14181D]/60 opacity-60 text-[#8E95A0]"
      )}
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        {/* Левая колонка: Чекбокс + Календарный лист + Название и Аргументы выбора */}
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggleIncluded}
            title={
              isIncluded
                ? "Включено в подборку клиента"
                : "Включить мероприятие в подборку"
            }
            className={cn(
              "flex h-4 w-4 shrink-0 self-center items-center justify-center rounded-[3px] border transition-colors cursor-pointer",
              isIncluded
                ? "border-[#E5C378] bg-[#E5C378] text-[#1A1405]"
                : "border-[#262D35] bg-[#12161A] hover:border-[#E5C378]"
            )}
          >
            {isIncluded && <Check className="h-3 w-3 stroke-[3]" />}
          </button>

          {/* Календарный лист даты */}
          <div
            className={cn(
              "flex min-h-[64px] min-w-[62px] shrink-0 self-center flex-col items-center justify-center rounded-[6px] border border-[#7C5A20]/50 bg-[#161B21] px-2 py-2 tabular-nums shadow-inner transition-colors",
              isIncluded ? "text-white" : "text-[#8E95A0]"
            )}
          >
            <span className="text-sm font-bold leading-none">
              {cal.dayText}
            </span>
            <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider opacity-85 leading-none">
              {cal.monthText}
            </span>
            <span className="mt-1 text-[11px] opacity-75 leading-none">
              {cal.durationText}
            </span>
          </div>

          {/* Основная информация о площадке */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8E95A0]">
              <span className="font-semibold text-[#D1D5DB]">{formatName}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-medium text-[#D1D5DB]">
                {item.is_online ? (
                  <Globe className="h-3 w-3 text-[#529E85]" strokeWidth={1.5} />
                ) : (
                  <MapPin
                    className="h-3 w-3 text-[#8E95A0]"
                    strokeWidth={1.5}
                  />
                )}
                {locationLabel}
              </span>
              {item.venue && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 truncate max-w-[240px]">
                    <Building
                      className="h-3 w-3 shrink-0 opacity-70"
                      strokeWidth={1.5}
                    />
                    {item.venue}
                  </span>
                </>
              )}
              {isFreeTariff && (
                <Badge
                  variant="ebEmerald"
                  asSlanted={false}
                  className="ml-1 text-[11px]"
                >
                  Бесплатно
                </Badge>
              )}
              {item.data_status === "needs_enrichment" && (
                <Badge
                  variant="ebAmber"
                  asSlanted={false}
                  className="ml-1 text-[11px]"
                  title={
                    humanizedWarnings.join(" • ") ||
                    "Карточка требует обогащения данных"
                  }
                >
                  Требует обогащения
                </Badge>
              )}
            </div>

            <div className="mt-1 flex items-start justify-between gap-2">
              <h3
                onClick={onOpenDetails}
                className={cn(
                  "font-serif text-[15px] font-semibold leading-snug text-white transition-colors",
                  onOpenDetails && "cursor-pointer hover:text-[#E5C378]"
                )}
                title={
                  onOpenDetails
                    ? "Нажмите, чтобы открыть карточку мероприятия и все тарифы"
                    : undefined
                }
              >
                {item.canonical_title}
              </h3>

              {onOpenDetails && (
                <button
                  type="button"
                  onClick={onOpenDetails}
                  className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-serif italic text-[#8E95A0] transition-colors hover:text-[#E5C378] cursor-pointer"
                >
                  <span>О площадке</span>
                  <ChevronRight className="h-3 w-3" strokeWidth={2} />
                </button>
              )}
            </div>

            {item.themes.length > 0 && (
              <p className="mt-0.5 text-[11px] text-[#8E95A0]">
                Темы: {item.themes.join(" · ")}
              </p>
            )}

            {humanizedWarnings.length > 0 && (
              <div className="mt-1.5">
                <button
                  type="button"
                  onClick={() => setIsWarningsExpanded((p) => !p)}
                  title={`Уточнить данные:\n${humanizedWarnings.map((w) => `• ${w}`).join("\n")}`}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-[4px] border border-[#7C4A19]/70 bg-[#22160C]/80 px-2 py-0.5 text-[11px] text-[#E59837] hover:border-[#E59837]/80 transition-colors cursor-pointer"
                >
                  <AlertTriangle
                    className="h-3 w-3 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span className="font-medium shrink-0">
                    Уточнить данные ({humanizedWarnings.length})
                  </span>
                  <span className="truncate text-[#FDE68A]/80">
                    · {humanizedWarnings[0]}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 shrink-0 transition-transform duration-150",
                      isWarningsExpanded && "rotate-180"
                    )}
                    strokeWidth={2}
                  />
                </button>
                {isWarningsExpanded && (
                  <ul className="mt-1.5 list-disc space-y-0.5 rounded-[4px] border border-[#7C4A19]/50 bg-[#1B120A]/90 py-1.5 pl-6 pr-2.5 text-[11px] text-[#FDE68A]/90">
                    {humanizedWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Блок «Аргументы выбора и целевая аудитория» с редактированием по клику */}
            <div className="mt-2 rounded-[6px] border-l-2 border-[#E5C378] bg-[#161B21] pl-2.5 pr-2 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8E95A0]">
                  Аргументы выбора площадки и ЦА
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingRationale((p) => !p)}
                  className="inline-flex items-center gap-1 text-[11px] text-[#8E95A0] hover:text-[#E5C378]"
                >
                  <Edit3 className="h-3 w-3" strokeWidth={1.5} />
                  <span>{isEditingRationale ? "Готово" : "Изменить"}</span>
                </button>
              </div>

              {isEditingRationale ? (
                <textarea
                  id={`bundle-rationale-${item.event_id}`}
                  name={`rationale_${item.event_id}`}
                  aria-label={`Аргументы выбора площадки ${item.canonical_title}`}
                  rows={2}
                  value={rationale}
                  onChange={(e) => onUpdateRationale(e.target.value)}
                  className="mt-1 w-full rounded border border-[#262D35] bg-[#12161A] p-1.5 text-xs text-white [color-scheme:dark] outline-none focus:outline-none focus-visible:outline-none active:outline-none focus:border-[#E5C378] focus:shadow-[0_0_0_1px_rgba(229,195,120,0.25)] transition-colors duration-150"
                />
              ) : (
                <p
                  onClick={() => setIsEditingRationale(true)}
                  className="mt-0.5 cursor-pointer text-xs leading-relaxed text-[#D1D5DB] hover:text-white"
                  title="Нажмите, чтобы отредактировать аргументацию для клиента"
                >
                  {rationale}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Правая колонка: Выбор тарифа и стоимость */}
        <div className="flex shrink-0 flex-col justify-between gap-1.5 border-t border-[#262D35] pt-2.5 lg:w-[255px] lg:border-l lg:border-t-0 lg:pl-3.5 lg:pt-0">
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#8E95A0]">Тариф участия:</span>
              <Badge
                variant={
                  selectedTariff.participation_role === "speaker"
                    ? "ebGold"
                    : selectedTariff.participation_role === "sponsor"
                      ? "ebRose"
                      : "ebBlue"
                }
              >
                {ROLE_BADGE_LABELS[selectedTariff.participation_role]}
              </Badge>
            </div>

            <CustomSelect
              value={selectedTariff.tariff_id}
              onChange={(newId) => onChangeTariff(Number(newId))}
              options={item.available_tariffs.map((t) => ({
                value: t.tariff_id,
                label: `${t.tariff_name} — ${formatRub(t.price)}`,
              }))}
              className="mt-1.5 w-full"
              buttonClassName="w-full h-8"
            />
          </div>

          <div className="mt-1.5 flex flex-col gap-1 tabular-nums">
            <div className="flex items-baseline gap-2">
              <span
                className={cn(
                  "text-sm font-bold",
                  isFreeTariff ? "text-[#34D399]" : "text-white"
                )}
              >
                {formatRub(selectedTariff.price)}
              </span>
            </div>

            <span className="text-[11px] text-[#8E95A0]">
              {isFreeTariff
                ? "Бесплатное участие"
                : selectedTariff.is_vat_included
                  ? "Итого с НДС"
                  : "Базовый тариф"}
            </span>
          </div>

          {selectedTariff.included_benefits && (
            <p
              className="truncate text-[11px] text-[#8E95A0]"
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
                "mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer select-none",
                isIncluded
                  ? "border-[#34D399]/70 bg-[#0E241E] text-[#34D399] hover:border-[#34D399] hover:bg-[#133129]"
                  : "border-[#7C5A20]/80 bg-[#1E190E] text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white"
              )}
            >
              {isIncluded ? (
                <>
                  <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />
                  <span>Включено в КП</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5 shrink-0 stroke-[2.25]" />
                  <span>Включить в КП</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
