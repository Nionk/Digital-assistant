import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Compass, FileUp, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useManagerEventsCatalog } from "@/api/queries";
import type {
  CatalogEventItemOut,
  CatalogEventsFilterParams,
} from "@/api/types";
import { EventDetailsDrawer } from "./EventDetailsDrawer";
import { EventImportModal } from "./EventImportModal";
import { ScraperRunModal } from "./ScraperRunModal";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  buildCityMultiOptions,
  buildThemeMultiOptions,
  filterAndSortCatalogEvents,
  getTodayIsoDate,
  isEventWithoutPrice,
  isPastEvent,
} from "./catalog/catalogUtils";
import { CatalogHeaderAndFilters } from "./catalog/CatalogHeaderAndFilters";
import { CatalogTable } from "./catalog/CatalogTable";
import { CatalogCardsGrid } from "./catalog/CatalogCardsGrid";

const CARD_COLS_STORAGE_KEY = "exedra-catalog-card-cols-v1";

function readStoredCardCols(): 2 | 3 {
  if (typeof window === "undefined") return 3;
  try {
    const raw = window.localStorage.getItem(CARD_COLS_STORAGE_KEY);
    return raw === "2" ? 2 : 3;
  } catch {
    return 3;
  }
}

/**
 * База площадок (реестр отраслевых мероприятий) в кабинете менеджера.
 * По умолчанию открывается в просторном карточном виде (3 колонки + режим чтения 2 колонки),
 * с переключением в компактную таблицу, быстрыми срезами и глобальным PDF drop-zone.
 */
export function EventsCatalogView() {
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedFormat, setSelectedFormat] = React.useState<string>("all");
  const [selectedRole, setSelectedRole] = React.useState<string>("all");
  const [selectedCities, setSelectedCities] = React.useState<string[]>([]);
  const [selectedThemes, setSelectedThemes] = React.useState<string[]>([]);
  const [selectedDataStatus, setSelectedDataStatus] = React.useState<string>("all");
  const [dateFrom, setDateFrom] = React.useState<string>("");
  const [dateTo, setDateTo] = React.useState<string>("");
  const [sortBy, setSortBy] = React.useState<string>("date_asc");
  const [onlyWithoutPrice, setOnlyWithoutPrice] = React.useState<boolean>(false);
  const [onlyUpcoming, setOnlyUpcoming] = React.useState<boolean>(false);
  const [viewMode, setViewMode] = React.useState<"table" | "cards">("cards");
  const [cardCols, setCardCols] = React.useState<2 | 3>(readStoredCardCols);
  const [selectedEventIdForDrawer, setSelectedEventIdForDrawer] =
    React.useState<number | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = React.useState(false);
  const [droppedPdfFile, setDroppedPdfFile] = React.useState<File | null>(null);
  const [isGlobalDragging, setIsGlobalDragging] = React.useState(false);
  const [isScraperModalOpen, setIsScraperModalOpen] = React.useState(false);
  const [copiedEventId, setCopiedEventId] = React.useState<number | null>(null);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragCounterRef = React.useRef(0);

  const handleCardColsChange = (cols: 2 | 3) => {
    setCardCols(cols);
    try {
      window.localStorage.setItem(CARD_COLS_STORAGE_KEY, String(cols));
    } catch {
      // игнорируем недоступность localStorage
    }
  };

  const isDateRangeInvalid = Boolean(dateFrom && dateTo && dateTo < dateFrom);

  const catalogFilters = React.useMemo<CatalogEventsFilterParams | undefined>(() => {
    const status =
      selectedDataStatus === "ready" || selectedDataStatus === "needs_enrichment"
        ? selectedDataStatus
        : null;
    const validDateFrom = !isDateRangeInvalid && dateFrom ? dateFrom : null;
    const validDateTo = !isDateRangeInvalid && dateTo ? dateTo : null;
    if (!status && !validDateFrom && !validDateTo) return undefined;
    return {
      data_status: status,
      date_from: validDateFrom,
      date_to: validDateTo,
    };
  }, [selectedDataStatus, dateFrom, dateTo, isDateRangeInvalid]);

  const { data, isLoading } = useManagerEventsCatalog(true, catalogFilters);

  const events = React.useMemo(() => data?.events || [], [data?.events]);

  const selectedEventForDrawer = React.useMemo(() => {
    if (selectedEventIdForDrawer === null) return null;
    return events.find((e) => e.event_id === selectedEventIdForDrawer) ?? null;
  }, [events, selectedEventIdForDrawer]);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyLocation = async (
    e: React.MouseEvent,
    ev: CatalogEventItemOut
  ) => {
    e.stopPropagation();
    const fullText = ev.is_online
      ? "Онлайн"
      : `${ev.city || ""}${ev.venue ? `, ${ev.venue}` : ""}`.trim();
    if (!fullText) return;
    const ok = await copyTextToClipboard(fullText, {
      successMessage: `Адрес скопирован: ${fullText}`,
    });
    if (!ok) return;
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopiedEventId(ev.event_id);
    copyTimerRef.current = setTimeout(() => {
      setCopiedEventId((prev) => (prev === ev.event_id ? null : prev));
    }, 2000);
  };

  const cityOptions = React.useMemo(
    () => buildCityMultiOptions(events),
    [events]
  );

  const themeMultiOptions = React.useMemo(
    () => buildThemeMultiOptions(events),
    [events]
  );

  const todayIso = getTodayIsoDate();

  const withoutPriceCount = React.useMemo(
    () => events.filter(isEventWithoutPrice).length,
    [events]
  );

  const upcomingCount = React.useMemo(
    () => events.filter((e) => !isPastEvent(e, todayIso)).length,
    [events, todayIso]
  );

  const roleCounts = React.useMemo(() => {
    const counts: Record<string, number> = {
      speaker: 0,
      delegate: 0,
      sponsor: 0,
    };
    for (const ev of events) {
      const roles = new Set(ev.tariffs.map((t) => t.participation_role));
      for (const r of roles) {
        counts[r] = (counts[r] ?? 0) + 1;
      }
    }
    return counts;
  }, [events]);

  const baseFilteredEvents = React.useMemo(
    () =>
      filterAndSortCatalogEvents(events, {
        selectedFormat,
        selectedRole,
        selectedCities,
        selectedThemes,
        onlyWithoutPrice,
        onlyUpcoming: false,
        searchQuery,
        sortBy,
        todayIso,
      }),
    [
      events,
      selectedFormat,
      selectedRole,
      selectedCities,
      selectedThemes,
      onlyWithoutPrice,
      searchQuery,
      sortBy,
      todayIso,
    ]
  );

  const hiddenPastCount = React.useMemo(
    () =>
      onlyUpcoming
        ? baseFilteredEvents.filter((e) => isPastEvent(e, todayIso)).length
        : 0,
    [baseFilteredEvents, onlyUpcoming, todayIso]
  );

  const filteredEvents = React.useMemo(
    () =>
      onlyUpcoming
        ? baseFilteredEvents.filter((e) => !isPastEvent(e, todayIso))
        : baseFilteredEvents,
    [baseFilteredEvents, onlyUpcoming, todayIso]
  );

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedFormat !== "all" ||
    selectedRole !== "all" ||
    selectedCities.length > 0 ||
    selectedThemes.length > 0 ||
    selectedDataStatus !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    onlyWithoutPrice ||
    onlyUpcoming;

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedFormat("all");
    setSelectedRole("all");
    setSelectedCities([]);
    setSelectedThemes([]);
    setSelectedDataStatus("all");
    setDateFrom("");
    setDateTo("");
    setSortBy("date_asc");
    setOnlyWithoutPrice(false);
    setOnlyUpcoming(false);
  };

  const isAnyOverlayOpen =
    isImportModalOpen || isScraperModalOpen || selectedEventIdForDrawer !== null;

  React.useEffect(() => {
    if (isAnyOverlayOpen) {
      dragCounterRef.current = 0;
      setIsGlobalDragging(false);
    }
  }, [isAnyOverlayOpen]);

  React.useEffect(() => {
    const resetDrag = () => {
      dragCounterRef.current = 0;
      setIsGlobalDragging(false);
    };
    window.addEventListener("dragend", resetDrag);
    return () => window.removeEventListener("dragend", resetDrag);
  }, []);

  const hasDraggedFiles = (e: React.DragEvent<HTMLDivElement>): boolean =>
    Array.from(e.dataTransfer.types).includes("Files");

  const handleGlobalDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (isAnyOverlayOpen || !hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    if (dragCounterRef.current === 1) {
      setIsGlobalDragging(true);
    }
  };

  const handleGlobalDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (isAnyOverlayOpen || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleGlobalDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (isAnyOverlayOpen || !hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsGlobalDragging(false);
    }
  };

  const handleGlobalDrop = (e: React.DragEvent<HTMLDivElement>) => {
    dragCounterRef.current = 0;
    setIsGlobalDragging(false);
    if (isAnyOverlayOpen || !hasDraggedFiles(e)) return;
    e.preventDefault();

    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      toast.error("Поддерживаются только файлы формата PDF (.pdf).");
      return;
    }
    if (file.size === 0) {
      toast.error("Выбранный PDF-файл пуст.");
      return;
    }

    setDroppedPdfFile(file);
    setIsImportModalOpen(true);
  };

  return (
    <div
      onDragEnter={handleGlobalDragEnter}
      onDragOver={handleGlobalDragOver}
      onDragLeave={handleGlobalDragLeave}
      onDrop={handleGlobalDrop}
      onDragEnd={() => {
        dragCounterRef.current = 0;
        setIsGlobalDragging(false);
      }}
      className="relative mx-auto max-w-[1360px] px-4 py-5 sm:px-6 space-y-4"
    >
      <CatalogHeaderAndFilters
        totalCount={events.length}
        filteredCount={filteredEvents.length}
        withoutPriceCount={withoutPriceCount}
        upcomingCount={upcomingCount}
        hiddenPastCount={hiddenPastCount}
        roleCounts={roleCounts}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        selectedFormat={selectedFormat}
        onFormatChange={setSelectedFormat}
        selectedRole={selectedRole}
        onRoleChange={setSelectedRole}
        cityOptions={cityOptions}
        selectedCities={selectedCities}
        onCitiesChange={setSelectedCities}
        themeMultiOptions={themeMultiOptions}
        selectedThemes={selectedThemes}
        onThemesChange={setSelectedThemes}
        selectedDataStatus={selectedDataStatus}
        onDataStatusChange={setSelectedDataStatus}
        dateFrom={dateFrom}
        onDateFromChange={setDateFrom}
        dateTo={dateTo}
        onDateToChange={setDateTo}
        isDateRangeInvalid={isDateRangeInvalid}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        onlyWithoutPrice={onlyWithoutPrice}
        onSetOnlyWithoutPrice={setOnlyWithoutPrice}
        onlyUpcoming={onlyUpcoming}
        onToggleUpcoming={() => setOnlyUpcoming((prev) => !prev)}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        cardCols={cardCols}
        onCardColsChange={handleCardColsChange}
        onOpenImportModal={() => setIsImportModalOpen(true)}
        onOpenScraperModal={() => setIsScraperModalOpen(true)}
      />

      {isLoading ? (
        <div className="ex-sheet p-12 text-center">
          <div
            className="mx-auto h-7 w-7 rounded-full border-2 animate-spin"
            style={{
              borderColor: "var(--border-control)",
              borderTopColor: "var(--accent)",
            }}
          />
          <p
            className="mt-3 text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Загрузка базы отраслевых площадок и тарифов...
          </p>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="ex-sheet p-10 text-center">
          <Compass
            className="mx-auto h-9 w-9"
            style={{ color: "var(--ink-muted)" }}
            strokeWidth={1.5}
          />
          <h3
            className="mt-3 text-sm font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            {onlyUpcoming && hiddenPastCount > 0
              ? "Предстоящих мероприятий по заданным фильтрам нет"
              : "Мероприятия по заданным фильтрам не найдены"}
          </h3>
          <p
            className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed"
            style={{ color: "var(--ink-muted)" }}
          >
            {onlyUpcoming && hiddenPastCount > 0
              ? `В архиве найдено прошедших площадок: ${hiddenPastCount}. Покажите их в один клик или сбросьте фильтры.`
              : "Попробуйте смягчить критерии: сбросить тему, формат, роль или переключить срез готовности."}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {onlyUpcoming && hiddenPastCount > 0 && (
              <button
                type="button"
                onClick={() => setOnlyUpcoming(false)}
                className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                Показать прошедшие ({hiddenPastCount})
              </button>
            )}
            <button
              type="button"
              onClick={handleResetFilters}
              className="ex-btn-cta ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-medium cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Сбросить фильтры</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <AnimatePresence mode="wait" initial={false}>
            {viewMode === "table" ? (
              <CatalogTable
                key="catalog-table"
                events={filteredEvents}
                todayIso={todayIso}
                selectedEventId={selectedEventForDrawer?.event_id ?? null}
                copiedEventId={copiedEventId}
                onSelectEvent={setSelectedEventIdForDrawer}
                onCopyLocation={handleCopyLocation}
              />
            ) : (
              <CatalogCardsGrid
                key="catalog-cards"
                events={filteredEvents}
                todayIso={todayIso}
                cardCols={cardCols}
                selectedEventId={selectedEventForDrawer?.event_id ?? null}
                copiedEventId={copiedEventId}
                onSelectEvent={setSelectedEventIdForDrawer}
                onCopyLocation={handleCopyLocation}
              />
            )}
          </AnimatePresence>

          {onlyUpcoming && hiddenPastCount > 0 && (
            <div className="ex-sheet flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
              <span style={{ color: "var(--ink-muted)" }}>
                Скрыто прошедших мероприятий:{" "}
                <strong
                  className="font-semibold tabular-nums"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {hiddenPastCount}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setOnlyUpcoming(false)}
                className="ex-control ex-focus-ring inline-flex h-7 items-center px-2.5 text-xs font-medium cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                Показать архив ({hiddenPastCount})
              </button>
            </div>
          )}
        </>
      )}

      <EventDetailsDrawer
        event={selectedEventForDrawer}
        eventId={selectedEventIdForDrawer}
        isOpen={selectedEventIdForDrawer !== null}
        onClose={() => setSelectedEventIdForDrawer(null)}
      />

      <EventImportModal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setDroppedPdfFile(null);
        }}
        initialFile={droppedPdfFile}
        onOpenEventDetails={(eventId) => setSelectedEventIdForDrawer(eventId)}
      />

      <ScraperRunModal
        isOpen={isScraperModalOpen}
        onClose={() => setIsScraperModalOpen(false)}
        onOpenEventDetails={(eventId) => {
          setSelectedEventIdForDrawer(eventId);
          setIsScraperModalOpen(false);
        }}
      />

      {/* Плавное размытие фона при перетаскивании PDF-файла на страницу каталога */}
      <AnimatePresence>
        {isGlobalDragging && !isAnyOverlayOpen && (
          <motion.div
            key="catalog-global-drop-overlay"
            initial={{ opacity: 0.001 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="ex-scrim-modal pointer-events-none fixed inset-0 z-[9990] flex items-center justify-center p-6"
          >
            <div
              className="ex-sheet flex max-w-md flex-col items-center justify-center px-8 py-10 text-center"
              style={{
                borderStyle: "dashed",
                borderWidth: "2px",
                borderColor: "var(--accent)",
                boxShadow: "var(--shadow-modal)",
              }}
            >
              <div
                className="flex h-12 w-12 items-center justify-center rounded-full"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <FileUp className="h-6 w-6" strokeWidth={1.75} />
              </div>
              <p
                className="mt-4 text-sm font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                Отпустите PDF-брошюру для быстрого импорта площадки
              </p>
              <p
                className="mt-1.5 text-xs"
                style={{ color: "var(--ink-muted)" }}
              >
                Откроется окно импорта с уже прикреплённым файлом
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
