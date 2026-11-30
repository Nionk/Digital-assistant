import * as React from "react";
import {
  Search,
  CalendarCheck,
  X,
  RotateCcw,
  LayoutList,
  LayoutGrid,
  ArrowUpDown,
  Upload,
  Radar,
  SlidersHorizontal,
  ChevronDown,
  Columns2,
  Columns3,
} from "lucide-react";
import { CustomSelect } from "@/components/ui/custom-select";
import { DateInput } from "@/components/ui/date-input";
import {
  SearchableMultiSelectPopover,
  type MultiSelectOption,
} from "@/components/ui/searchable-multi-select-popover";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import {
  FORMAT_OPTIONS,
  ROLE_FILTER_OPTIONS,
  SORT_OPTIONS,
} from "./catalogUtils";

type QuickSlice = "all" | "ready" | "needs_enrichment" | "no_price";

interface CatalogHeaderAndFiltersProps {
  totalCount: number;
  filteredCount: number;
  withoutPriceCount: number;
  upcomingCount: number;
  hiddenPastCount: number;
  roleCounts: Record<string, number>;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  selectedFormat: string;
  onFormatChange: (value: string) => void;
  selectedRole: string;
  onRoleChange: (value: string) => void;
  cityOptions: MultiSelectOption[];
  selectedCities: string[];
  onCitiesChange: (values: string[]) => void;
  themeMultiOptions: MultiSelectOption[];
  selectedThemes: string[];
  onThemesChange: (values: string[]) => void;
  selectedDataStatus: string;
  onDataStatusChange: (value: string) => void;
  dateFrom: string;
  onDateFromChange: (value: string) => void;
  dateTo: string;
  onDateToChange: (value: string) => void;
  isDateRangeInvalid: boolean;
  sortBy: string;
  onSortByChange: (value: string) => void;
  onlyWithoutPrice: boolean;
  onSetOnlyWithoutPrice: (value: boolean) => void;
  onlyUpcoming: boolean;
  onToggleUpcoming: () => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  viewMode: "table" | "cards";
  onViewModeChange: (mode: "table" | "cards") => void;
  cardCols: 2 | 3;
  onCardColsChange: (cols: 2 | 3) => void;
  onOpenImportModal: () => void;
  onOpenScraperModal: () => void;
}

export function CatalogHeaderAndFilters({
  totalCount,
  filteredCount,
  withoutPriceCount,
  upcomingCount,
  hiddenPastCount,
  roleCounts,
  searchQuery,
  onSearchQueryChange,
  selectedFormat,
  onFormatChange,
  selectedRole,
  onRoleChange,
  cityOptions,
  selectedCities,
  onCitiesChange,
  themeMultiOptions,
  selectedThemes,
  onThemesChange,
  selectedDataStatus,
  onDataStatusChange,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  isDateRangeInvalid,
  sortBy,
  onSortByChange,
  onlyWithoutPrice,
  onSetOnlyWithoutPrice,
  onlyUpcoming,
  onToggleUpcoming,
  hasActiveFilters,
  onResetFilters,
  viewMode,
  onViewModeChange,
  cardCols,
  onCardColsChange,
  onOpenImportModal,
  onOpenScraperModal,
}: CatalogHeaderAndFiltersProps) {
  const [isMoreOpen, setIsMoreOpen] = React.useState(false);

  const roleSelectOptions = React.useMemo(
    () =>
      ROLE_FILTER_OPTIONS.map((opt) => ({
        ...opt,
        subLabel:
          opt.value === "all"
            ? String(totalCount)
            : String(roleCounts[opt.value] ?? 0),
      })),
    [roleCounts, totalCount]
  );

  const activeSlice: QuickSlice = onlyWithoutPrice
    ? "no_price"
    : selectedDataStatus === "ready"
      ? "ready"
      : selectedDataStatus === "needs_enrichment"
        ? "needs_enrichment"
        : "all";

  const handleSliceChange = (next: QuickSlice) => {
    if (next === "no_price") {
      onDataStatusChange("all");
      onSetOnlyWithoutPrice(true);
      return;
    }
    onSetOnlyWithoutPrice(false);
    onDataStatusChange(next);
  };

  const quickSliceOptions: SegmentedOption<QuickSlice>[] = React.useMemo(
    () => [
      { value: "all", label: "Все" },
      { value: "ready", label: "Готово к КП" },
      { value: "needs_enrichment", label: "Нужны данные" },
      {
        value: "no_price",
        label: "Без цены",
        badge: withoutPriceCount > 0 ? withoutPriceCount : undefined,
        title: "Показать площадки без тарифов с известной стоимостью",
      },
    ],
    [withoutPriceCount]
  );

  const viewModeOptions: SegmentedOption<"cards" | "table">[] = React.useMemo(
    () => [
      {
        value: "cards",
        label: "Карточки",
        icon: <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.75} />,
        hideLabelOnMobile: true,
        title: "Вид карточек",
      },
      {
        value: "table",
        label: "Таблица",
        icon: <LayoutList className="h-3.5 w-3.5" strokeWidth={1.75} />,
        hideLabelOnMobile: true,
        title: "Компактная таблица",
      },
    ],
    []
  );

  const colsOptions: SegmentedOption<"3" | "2">[] = React.useMemo(
    () => [
      {
        value: "3",
        label: "3 кол.",
        icon: <Columns3 className="h-3.5 w-3.5" strokeWidth={1.75} />,
        hideLabelOnMobile: true,
        title: "3 колонки — обзорный масштаб",
      },
      {
        value: "2",
        label: "2 кол.",
        icon: <Columns2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
        hideLabelOnMobile: true,
        title: "2 колонки — увеличенный комфортный масштаб для чтения",
      },
    ],
    []
  );

  const secondaryActiveCount =
    (selectedFormat !== "all" ? 1 : 0) +
    (sortBy !== "date_asc" ? 1 : 0) +
    (dateFrom || dateTo ? 1 : 0) +
    (onlyUpcoming ? 1 : 0);

  return (
    <section className="ex-sheet p-4 sm:p-5">
      {/* Уровень 1: заголовок, счётчик, поиск и ключевые действия */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h1
              className="text-lg font-semibold tracking-[-0.015em]"
              style={{ color: "var(--ink-primary)" }}
            >
              База площадок
            </h1>
            <span
              className="text-xs tabular-nums"
              style={{ color: "var(--ink-muted)" }}
            >
              {filteredCount === totalCount
                ? `${totalCount} в реестре`
                : `Показано ${filteredCount} из ${totalCount}`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: "var(--ink-muted)" }}
              strokeWidth={1.75}
            />
            <input
              id="catalog-search"
              name="catalog_search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Поиск по названию, КРТ, BIM..."
              aria-label="Поиск мероприятий по названию или теме"
              className="ex-input h-9 w-full pl-8 pr-8 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange("")}
                aria-label="Очистить поиск"
                className="ex-focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 transition-colors hover:text-[var(--ink-primary)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
                title="Очистить поиск"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenImportModal}
            className="ex-control ex-focus-ring inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer"
            style={{ color: "var(--ink-primary)" }}
          >
            <Upload className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Импорт PDF / URL</span>
          </button>

          <button
            type="button"
            onClick={onOpenScraperModal}
            className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-medium cursor-pointer"
          >
            <Radar className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Запустить парсер</span>
          </button>
        </div>
      </div>

      {/* Уровень 2: быстрые срезы, ключевые фильтры, «Ещё ▾» и переключатель вида */}
      <div
        className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t pt-3.5"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            value={activeSlice}
            options={quickSliceOptions}
            onChange={handleSliceChange}
            layoutId="catalogQuickSlice"
            ariaLabel="Срез готовности площадок"
          />

          <SearchableMultiSelectPopover
            label="Локация"
            placeholder="Поиск города..."
            options={cityOptions}
            selectedValues={selectedCities}
            onChange={onCitiesChange}
            allSelectedLabel="Все локации"
            popoverWidthClass="w-72"
            triggerClassName="h-8 text-xs"
          />

          <SearchableMultiSelectPopover
            label="Тема"
            placeholder="Поиск темы (BIM, КРТ...)"
            options={themeMultiOptions}
            selectedValues={selectedThemes}
            onChange={onThemesChange}
            allSelectedLabel="Все темы"
            popoverWidthClass="w-80"
            triggerClassName="h-8 text-xs"
          />

          <CustomSelect
            value={selectedRole}
            onChange={(val) => onRoleChange(String(val))}
            options={roleSelectOptions}
            ariaLabel="Фильтр по роли участия"
            buttonClassName="h-8 min-w-[122px] text-xs"
          />

          <button
            type="button"
            onClick={() => setIsMoreOpen((prev) => !prev)}
            aria-expanded={isMoreOpen}
            data-active={isMoreOpen || secondaryActiveCount > 0}
            className="ex-chip-toggle ex-focus-ring inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>
              Ещё
              {secondaryActiveCount > 0 ? ` (${secondaryActiveCount})` : ""}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
                isMoreOpen && "rotate-180"
              )}
              strokeWidth={1.85}
            />
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="ex-btn-ghost ex-focus-ring inline-flex h-8 items-center gap-1 px-2 text-xs font-medium cursor-pointer"
              title="Сбросить все фильтры"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Сбросить</span>
            </button>
          )}
        </div>

        {/* Правый блок: масштаб карточек (3 кол. / 2 кол.) + Карточки / Таблица */}
        <div className="flex items-center gap-2 ml-auto">
          {viewMode === "cards" && (
            <SegmentedControl
              value={String(cardCols) as "3" | "2"}
              options={colsOptions}
              onChange={(val) => onCardColsChange(val === "2" ? 2 : 3)}
              layoutId="catalogCardColsPill"
              ariaLabel="Количество колонок карточек"
            />
          )}

          <SegmentedControl
            value={viewMode}
            options={viewModeOptions}
            onChange={onViewModeChange}
            layoutId="catalogViewModePill"
            ariaLabel="Режим отображения базы площадок"
          />
        </div>
      </div>

      {/* Скрываемые по клику «Ещё» дополнительные фильтры (чистый CSS grid-template-rows) */}
      <div className="ex-acc" data-open={isMoreOpen}>
        <div className="ex-acc-inner">
          <div
            className="mt-3.5 flex flex-wrap items-center gap-2.5 border-t pt-3 text-xs"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div className="flex items-center gap-1.5">
              <span style={{ color: "var(--ink-muted)" }}>Формат:</span>
              <CustomSelect
                value={selectedFormat}
                onChange={(val) => onFormatChange(String(val))}
                options={FORMAT_OPTIONS}
                ariaLabel="Формат мероприятия"
                buttonClassName="h-8 min-w-[136px] text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1"
                style={{ color: "var(--ink-muted)" }}
              >
                <ArrowUpDown className="h-3 w-3" strokeWidth={1.75} />
                <span>Сортировка:</span>
              </span>
              <CustomSelect
                value={sortBy}
                onChange={(val) => onSortByChange(String(val))}
                options={SORT_OPTIONS}
                ariaLabel="Сортировка списка"
                buttonClassName="h-8 min-w-[170px] text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span style={{ color: "var(--ink-muted)" }}>Период:</span>
              <DateInput
                id="catalog-date-from"
                name="catalog_date_from"
                value={dateFrom}
                onChange={onDateFromChange}
                ariaLabel="Дата проведения с"
                ariaInvalid={isDateRangeInvalid}
                inputClassName="h-8 w-[132px] text-xs"
              />
              <span style={{ color: "var(--ink-muted)" }}>—</span>
              <DateInput
                id="catalog-date-to"
                name="catalog_date_to"
                value={dateTo}
                onChange={onDateToChange}
                ariaLabel="Дата проведения по"
                ariaInvalid={isDateRangeInvalid}
                inputClassName="h-8 w-[132px] text-xs"
              />
              {isDateRangeInvalid && (
                <span
                  className="text-xs"
                  style={{ color: "var(--dot-danger)" }}
                >
                  Дата «по» раньше даты «с»
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleUpcoming}
              aria-pressed={onlyUpcoming}
              data-active={onlyUpcoming}
              title={
                onlyUpcoming && hiddenPastCount > 0
                  ? `Скрыто прошедших: ${hiddenPastCount}. Нажмите, чтобы показать архив`
                  : "Показать только предстоящие мероприятия"
              }
              className="ex-chip-toggle ex-focus-ring inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer tabular-nums"
            >
              <CalendarCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Только предстоящие ({upcomingCount})</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
