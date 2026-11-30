import * as React from "react";
import { createPortal } from "react-dom";
import {
  X,
  MapPin,
  Globe,
  Building,
  Check,
  Copy,
  Layers,
  ExternalLink,
  AlertTriangle,
  Upload,
  RefreshCw,
  Archive,
  Pencil,
  FileText,
  Download,
  Trash2,
  Loader2,
  ChevronDown,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiClient } from "@/api/client";
import type {
  CatalogEventItemOut,
  EventCreateManualIn,
  EventDocumentOut,
} from "@/api/types";
import {
  queryKeys,
  useArchiveEventMutation,
  useDeleteEventDocumentMutation,
  useEventDetail,
  useEventRefreshStatus,
  useRefreshEventMutation,
  useUpdateEventMutation,
} from "@/api/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  GoldShimmerBar,
  RotatingStatusText,
} from "@/components/ui/ai-shimmer-bar";
import { EventFieldsEditorForm } from "./EventFieldsEditorForm";
import { EventImportModal } from "./EventImportModal";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  FORMAT_LABELS,
  ROLE_BADGE_LABELS,
  formatCalendarBadge,
  formatDateRange,
  formatRub,
} from "@/lib/formatters";
import { humanizeMissingDataWarnings } from "@/lib/warnings";
import { cn } from "@/lib/utils";
import { getEventPriceSummary } from "./catalog/catalogUtils";

interface EventDetailsDrawerProps {
  event: CatalogEventItemOut | null;
  eventId?: number | null;
  isOpen: boolean;
  onClose: () => void;
}

function getSafeHttpUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function formatDocumentDate(rawIso: string): string {
  const parsed = new Date(rawIso);
  if (Number.isNaN(parsed.getTime())) return rawIso;
  return parsed.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Выдвижная шторка детального просмотра и редактирования мероприятия (Slide-over Drawer).
 * Позволяет менеджеру изучить и редактировать поля, тарифы, регламент и прикреплённые PDF-документы.
 */
export function EventDetailsDrawer({
  event,
  eventId = null,
  isOpen,
  onClose,
}: EventDetailsDrawerProps) {
  const resolvedEventId = eventId ?? event?.event_id ?? null;

  const [copied, setCopied] = React.useState(false);
  const [copiedAddress, setCopiedAddress] = React.useState(false);
  const [isEnrichModalOpen, setIsEnrichModalOpen] = React.useState(false);
  const [isEditing, setIsEditing] = React.useState(false);
  const [isRegulationOpen, setIsRegulationOpen] = React.useState(false);
  const [confirmArchive, setConfirmArchive] = React.useState(false);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = React.useState<
    number | null
  >(null);
  const [downloadingDocId, setDownloadingDocId] = React.useState<number | null>(
    null
  );
  const [isPollingRefresh, setIsPollingRefresh] = React.useState(false);

  const queryClient = useQueryClient();
  const { data: eventDetail, isLoading: isDetailLoading } = useEventDetail(
    resolvedEventId,
    isOpen
  );
  const refreshMutation = useRefreshEventMutation();
  const archiveMutation = useArchiveEventMutation();
  const updateMutation = useUpdateEventMutation();
  const deleteDocMutation = useDeleteEventDocumentMutation();
  const { data: refreshStatus } = useEventRefreshStatus(
    resolvedEventId,
    isOpen && isPollingRefresh
  );

  const summaryTimerRef = React.useRef<number | null>(null);
  const addressTimerRef = React.useRef<number | null>(null);
  const activeBlobRevokersRef = React.useRef<
    Map<string, ReturnType<typeof setTimeout>>
  >(new Map());

  React.useEffect(() => {
    setCopied(false);
    setCopiedAddress(false);
    setConfirmArchive(false);
    setConfirmDeleteDocId(null);
    setDownloadingDocId(null);
    setIsPollingRefresh(false);
    setIsEditing(false);
    setIsRegulationOpen(false);
  }, [resolvedEventId, isOpen]);

  React.useEffect(() => {
    if (!isPollingRefresh || !refreshStatus) return;
    if (refreshStatus.status === "completed") {
      setIsPollingRefresh(false);
      queryClient.invalidateQueries({ queryKey: queryKeys.managerEventsRoot });
      if (resolvedEventId !== null) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.eventDetail(resolvedEventId),
        });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.managerDashboard });
      queryClient.invalidateQueries({ queryKey: queryKeys.scraperLatestRun });
      if (refreshStatus.updated) {
        toast.success(
          refreshStatus.message || "Карточка мероприятия обновлена с сайта"
        );
      } else {
        toast.info(refreshStatus.message || "Изменений на сайте не обнаружено");
      }
    } else if (refreshStatus.status === "failed") {
      setIsPollingRefresh(false);
      toast.error(
        refreshStatus.error ||
          refreshStatus.message ||
          "Не удалось обновить карточку с сайта"
      );
    }
  }, [isPollingRefresh, refreshStatus, queryClient, resolvedEventId]);

  React.useEffect(() => {
    const revokers = activeBlobRevokersRef.current;
    return () => {
      if (summaryTimerRef.current !== null) {
        window.clearTimeout(summaryTimerRef.current);
      }
      if (addressTimerRef.current !== null) {
        window.clearTimeout(addressTimerRef.current);
      }
      for (const [blobUrl, timerId] of revokers.entries()) {
        clearTimeout(timerId);
        URL.revokeObjectURL(blobUrl);
      }
      revokers.clear();
    };
  }, []);

  React.useEffect(() => {
    if (!isOpen || isEnrichModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !updateMutation.isPending) {
        if (isEditing) {
          setIsEditing(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isEnrichModalOpen, isEditing, updateMutation.isPending, onClose]);

  const activeEvent = eventDetail ?? event;

  const combinedMissingNotes = React.useMemo(() => {
    if (!activeEvent) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const label of activeEvent.missing_fields_labels) {
      const k = label.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(label.trim());
      }
    }
    for (const w of humanizeMissingDataWarnings(
      activeEvent.missing_data_warnings
    )) {
      const k = w.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        list.push(w.trim());
      }
    }
    return list;
  }, [activeEvent]);

  const handleCopyAddress = async (addr: string) => {
    const ok = await copyTextToClipboard(addr, {
      successMessage: `Адрес скопирован: ${addr}`,
    });
    if (!ok) return;
    setCopiedAddress(true);
    if (addressTimerRef.current !== null) {
      window.clearTimeout(addressTimerRef.current);
    }
    addressTimerRef.current = window.setTimeout(() => {
      setCopiedAddress(false);
      addressTimerRef.current = null;
    }, 2000);
  };

  if (typeof document === "undefined") return null;
  if (!isOpen && !activeEvent) return null;

  const isRefreshing =
    refreshMutation.isPending ||
    isPollingRefresh ||
    refreshStatus?.status === "queued" ||
    refreshStatus?.status === "running";

  const handleCopySummary = async () => {
    if (!activeEvent) return;
    const formatLabel =
      FORMAT_LABELS[activeEvent.event_format] || activeEvent.event_format;
    const locationLabel = activeEvent.is_online
      ? "Онлайн"
      : activeEvent.city || "Россия";
    const safeWebsiteUrl = getSafeHttpUrl(activeEvent.website_url);
    const priceSummary = getEventPriceSummary(activeEvent);
    const priceLabel = priceSummary.subLabel
      ? `${priceSummary.label} (${priceSummary.subLabel})`
      : priceSummary.label;
    const text = `${activeEvent.canonical_title}\nДаты: ${formatDateRange(activeEvent.start_date, activeEvent.end_date)}\nФормат: ${formatLabel} (${locationLabel})\n${activeEvent.venue ? `Площадка: ${activeEvent.venue}\n` : ""}${safeWebsiteUrl ? `Сайт: ${safeWebsiteUrl}\n` : ""}Тарифы: ${priceLabel}\n\nОписание:\n${activeEvent.summary}`;
    const ok = await copyTextToClipboard(text, {
      successMessage: "Описание площадки и тарифов скопировано",
    });
    if (!ok) return;
    setCopied(true);
    if (summaryTimerRef.current !== null) {
      window.clearTimeout(summaryTimerRef.current);
    }
    summaryTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      summaryTimerRef.current = null;
    }, 2000);
  };

  const handleRefreshFromSite = async () => {
    if (!activeEvent) return;
    try {
      const res = await refreshMutation.mutateAsync({
        eventId: activeEvent.event_id,
        payload: { force: false },
      });
      if (res.status === "queued" || res.status === "running") {
        setIsPollingRefresh(true);
      } else if (res.updated) {
        toast.success(res.message || "Обновлено");
      } else {
        toast.info(res.message || "На сайте изменений нет");
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось обновить карточку с сайта"
      );
    }
  };

  const handleConfirmArchive = async () => {
    if (!activeEvent) return;
    try {
      await archiveMutation.mutateAsync(activeEvent.event_id);
      toast.success("Мероприятие убрано в архив");
      setConfirmArchive(false);
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось убрать мероприятие в архив"
      );
    }
  };

  const handleSaveEdit = async (payload: EventCreateManualIn) => {
    if (!activeEvent) return;
    try {
      await updateMutation.mutateAsync({
        eventId: activeEvent.event_id,
        payload,
      });
      toast.success("Изменения карточки мероприятия сохранены");
      setIsEditing(false);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось сохранить изменения карточки"
      );
      throw err;
    }
  };

  const handleDownloadDocument = async (doc: EventDocumentOut) => {
    if (!activeEvent || !doc.is_file_available) return;
    setDownloadingDocId(doc.id);
    try {
      const { blob, filename } = await apiClient.downloadEventDocument(
        activeEvent.event_id,
        doc.id,
        doc.original_filename
      );
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      const timerId = setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
        activeBlobRevokersRef.current.delete(blobUrl);
      }, 10_000);
      activeBlobRevokersRef.current.set(blobUrl, timerId);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось скачать PDF-документ"
      );
    } finally {
      setDownloadingDocId((prev) => (prev === doc.id ? null : prev));
    }
  };

  const handleDeleteDocument = async (documentId: number) => {
    if (!activeEvent) return;
    try {
      await deleteDocMutation.mutateAsync({
        eventId: activeEvent.event_id,
        documentId,
      });
      toast.success("PDF-документ удалён из карточки");
      setConfirmDeleteDocId(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось удалить PDF-документ"
      );
    }
  };

  const cal = activeEvent
    ? formatCalendarBadge(activeEvent.start_date, activeEvent.end_date)
    : null;
  const formatLabel = activeEvent
    ? FORMAT_LABELS[activeEvent.event_format] || activeEvent.event_format
    : "";
  const locationLabel = activeEvent
    ? activeEvent.is_online
      ? "Онлайн"
      : activeEvent.city || "Россия"
    : "";
  const safeWebsiteUrl = activeEvent
    ? getSafeHttpUrl(activeEvent.website_url)
    : null;
  const priceSummary = activeEvent ? getEventPriceSummary(activeEvent) : null;

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <div className="fixed inset-0 z-[9999] flex justify-end">
              {/* Полупрозрачный матовый фон */}
              <motion.div
                key="drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                onClick={() => {
                  if (!updateMutation.isPending) onClose();
                }}
                className="fixed inset-0 bg-black/75 backdrop-blur-sm"
              />

              {/* Панель шторки */}
              <motion.aside
                key="drawer-panel"
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className={cn(
                  "relative z-10 flex h-full w-full flex-col border-l border-[#7C5A20]/60 bg-[#161B22] text-white shadow-2xl transition-[max-width] duration-200",
                  isEditing ? "max-w-[660px]" : "max-w-[560px]"
                )}
              >
                {!activeEvent ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                    <Loader2 className="h-7 w-7 animate-spin text-[#E5C378]" />
                    <p className="mt-3 font-serif italic text-xs text-[#E5C378]">
                      Загрузка паспорта площадки...
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="border-b border-[#21262F] bg-[#12161A] p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-serif italic text-[#E5C378]">
                            <span
                              className="not-italic leading-none select-none shrink-0"
                              aria-hidden="true"
                            >
                              ✦
                            </span>
                            <span>
                              {isEditing
                                ? "Редактирование площадки"
                                : "Паспорт площадки"}
                            </span>
                          </span>
                          <span className="text-[#3A4553]">·</span>
                          <span className="font-medium text-[#D1D5DB]">
                            {formatLabel}
                          </span>
                          {activeEvent.data_status === "needs_enrichment" ? (
                            <Badge
                              variant="ebAmber"
                              asSlanted={false}
                              className="text-[11px]"
                            >
                              Требует обогащения
                            </Badge>
                          ) : activeEvent.data_status === "ready" ? (
                            <Badge
                              variant="ebEmerald"
                              asSlanted={false}
                              className="text-[11px]"
                            >
                              Готово
                            </Badge>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isEditing && (
                            <button
                              type="button"
                              disabled={isDetailLoading || !eventDetail}
                              onClick={() => setIsEditing(true)}
                              title={
                                isDetailLoading
                                  ? "Загружаем полную карточку..."
                                  : "Редактировать поля, тарифы и регламент"
                              }
                              className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#7C5A20]/50 bg-[#1E190E] px-2.5 py-1.5 text-xs font-medium text-[#E5C378] transition-all duration-150 hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white disabled:opacity-50 cursor-pointer outline-none"
                            >
                              {isDetailLoading ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                              )}
                              <span>Редактировать</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={updateMutation.isPending}
                            onClick={onClose}
                            aria-label="Закрыть шторку"
                            className="rounded-[6px] border border-[#7C5A20]/40 bg-[#161B21] p-1.5 text-[#E5C378] transition-all duration-150 hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white hover:shadow-[0_0_8px_rgba(229,195,120,0.25)] disabled:opacity-50 outline-none"
                          >
                            <X className="h-4 w-4 stroke-[2]" />
                          </button>
                        </div>
                      </div>

                      {!isEditing && cal && priceSummary && (
                        <>
                          <div className="mt-3 flex items-start gap-3.5">
                            {/* Календарный листок */}
                            <div className="flex min-h-[64px] min-w-[62px] shrink-0 flex-col items-center justify-center rounded-[6px] border border-[#7C5A20]/60 bg-[#161B21] px-2 py-2 tabular-nums shadow-inner">
                              <span className="text-sm font-bold leading-none text-white">
                                {cal.dayText}
                              </span>
                              <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-white/85 leading-none">
                                {cal.monthText}
                              </span>
                              <span className="mt-1 text-[11px] text-[#8E95A0] leading-none">
                                {cal.durationText}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <h2 className="font-serif text-base sm:text-lg font-bold leading-snug text-white">
                                {activeEvent.canonical_title}
                              </h2>
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#8E95A0]">
                                <span className="inline-flex items-center gap-1 font-medium text-[#D1D5DB]">
                                  {activeEvent.is_online ? (
                                    <Globe
                                      className="h-3.5 w-3.5 text-[#529E85]"
                                      strokeWidth={1.5}
                                    />
                                  ) : (
                                    <MapPin
                                      className="h-3.5 w-3.5 text-[#8E95A0]"
                                      strokeWidth={1.5}
                                    />
                                  )}
                                  <span>{locationLabel}</span>
                                </span>
                                {activeEvent.venue && (
                                  <>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-1 text-[#D1D5DB] leading-relaxed">
                                      <Building
                                        className="h-3.5 w-3.5 shrink-0 opacity-70"
                                        strokeWidth={1.5}
                                      />
                                      <span>{activeEvent.venue}</span>
                                    </span>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyAddress(
                                      activeEvent.is_online
                                        ? "Онлайн"
                                        : `${activeEvent.city || ""}${activeEvent.venue ? `, ${activeEvent.venue}` : ""}`.trim()
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-[4px] border border-[#7C5A20]/50 bg-[#161B21] px-2 py-0.5 text-[11px] text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white transition-all select-none cursor-pointer"
                                  title="Скопировать точный адрес площадки в буфер обмена"
                                >
                                  {copiedAddress ? (
                                    <>
                                      <Check className="h-3 w-3 text-[#34D399]" />
                                      <span className="text-[#34D399] font-medium">
                                        Скопировано
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>Скопировать адрес</span>
                                    </>
                                  )}
                                </button>
                                {safeWebsiteUrl && (
                                  <a
                                    href={safeWebsiteUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-[4px] border border-[#7C5A20]/50 bg-[#161B21] px-2 py-0.5 text-[11px] text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white transition-all select-none cursor-pointer"
                                    title="Перейти на официальный сайт мероприятия в новой вкладке"
                                  >
                                    <ExternalLink className="h-3 w-3 stroke-[2]" />
                                    <span>Сайт события</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Экспресс-сводка по стоимости и полноте карточки */}
                          <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-[#21262F] text-xs">
                            <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#262D35] bg-[#161B21] px-2.5 py-1 text-[11px] text-[#8E95A0]">
                              <Layers
                                className="h-3.5 w-3.5 text-[#E5C378]"
                                strokeWidth={1.5}
                              />
                              <span>Тарифов:</span>
                              <strong className="text-white font-bold tabular-nums">
                                {activeEvent.tariffs.length}
                              </strong>
                            </div>
                            <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#262D35] bg-[#161B21] px-2.5 py-1 text-[11px] text-[#8E95A0]">
                              <span>Входной порог:</span>
                              <strong className="text-white font-bold tabular-nums">
                                {priceSummary.label}
                              </strong>
                              {priceSummary.subLabel && (
                                <span className="text-[11px] text-[#E5C378]/90">
                                  ({priceSummary.subLabel})
                                </span>
                              )}
                            </div>
                            {activeEvent.missing_fields_count > 0 && (
                              <span
                                title={activeEvent.missing_fields_labels.join(
                                  " • "
                                )}
                                className="inline-flex items-center rounded-[6px] border border-[#7C4A19]/70 bg-[#22160C] px-2 py-1 text-[11px] font-medium text-[#E59837] tabular-nums cursor-help"
                              >
                                Пропусков: {activeEvent.missing_fields_count}
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex-1 space-y-5 overflow-y-auto p-5 scrollbar-thin">
                      {isEditing && eventDetail ? (
                        <EventFieldsEditorForm
                          key={`edit-${eventDetail.event_id}-${eventDetail.tariffs.length}`}
                          mode="edit"
                          initialEvent={eventDetail}
                          isSubmitting={updateMutation.isPending}
                          onSubmit={handleSaveEdit}
                          onCancel={() => setIsEditing(false)}
                        />
                      ) : (
                        <>
                          {(activeEvent.data_status === "needs_enrichment" ||
                            combinedMissingNotes.length > 0) && (
                            <div className="rounded-[8px] border border-[#7C4A19] bg-[#22160C] p-3 text-xs space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 font-semibold text-[#E59837]">
                                  <AlertTriangle className="h-4 w-4 shrink-0" />
                                  <span>Недостающие данные карточки</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  {eventDetail && (
                                    <button
                                      type="button"
                                      onClick={() => setIsEditing(true)}
                                      className="inline-flex items-center gap-1 rounded-[4px] border border-[#E5C378]/60 bg-[#1E190E] px-2 py-0.5 text-[11px] font-medium text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white transition-colors cursor-pointer"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      <span>Заполнить вручную</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setIsEnrichModalOpen(true)}
                                    className="inline-flex items-center gap-1 rounded-[4px] border border-[#E5C378]/60 bg-[#1E190E] px-2 py-0.5 text-[11px] font-medium text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white transition-colors cursor-pointer"
                                  >
                                    <Upload className="h-3 w-3" />
                                    <span>Дополнить из PDF / URL</span>
                                  </button>
                                </div>
                              </div>
                              {combinedMissingNotes.length > 0 ? (
                                <ul className="list-disc pl-4 space-y-0.5 text-[#FDE68A]/90">
                                  {combinedMissingNotes.map((w) => (
                                    <li key={w}>{w}</li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="text-[#FDE68A]/90">
                                  Загрузите PDF-брошюру или заполните тарифы
                                  вручную, чтобы перевести площадку в статус
                                  «Готово».
                                </p>
                              )}
                            </div>
                          )}

                          {/* Концепция и описание площадки */}
                          <div>
                            <span className="font-serif italic text-xs font-semibold tracking-wide text-[#E5C378]">
                              Концепция и профиль аудитории
                            </span>
                            <p className="mt-1.5 text-xs leading-relaxed text-[#D1D5DB]">
                              {activeEvent.summary}
                            </p>

                            {activeEvent.themes.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {activeEvent.themes.map((t) => (
                                  <span
                                    key={t}
                                    className="rounded-[4px] border border-[#262D35] bg-[#12161A] px-2 py-0.5 text-[11px] font-medium text-[#8E95A0]"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Блок прикреплённых PDF-документов */}
                          <div className="border-t border-[#21262F] pt-4">
                            <div className="mb-2.5 flex items-center justify-between gap-2">
                              <span className="font-serif italic text-xs font-semibold tracking-wide text-[#E5C378]">
                                Прикреплённые PDF-документы (
                                {activeEvent.documents.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => setIsEnrichModalOpen(true)}
                                className="inline-flex items-center gap-1 rounded-[4px] border border-[#7C5A20]/50 bg-[#1E190E] px-2 py-0.5 text-[11px] font-medium text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white transition-colors cursor-pointer"
                              >
                                <Upload className="h-3 w-3" />
                                <span>Загрузить PDF</span>
                              </button>
                            </div>

                            {activeEvent.documents.length === 0 ? (
                              <div className="rounded-[8px] border border-dashed border-[#262D35] bg-[#12161A]/60 px-3 py-3 text-center text-[11px] text-[#8E95A0]">
                                PDF-брошюры и коммерческие предложения пока не
                                прикреплены.
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {activeEvent.documents.map((doc) => {
                                  const isDownloading =
                                    downloadingDocId === doc.id;
                                  const isConfirmingDelete =
                                    confirmDeleteDocId === doc.id;

                                  return (
                                    <div
                                      key={doc.id}
                                      className="rounded-[8px] border border-[#262D35] bg-[#12161A] p-2.5 text-xs space-y-2"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2 min-w-0">
                                          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] border border-[#7C5A20]/50 bg-[#161B22]">
                                            <FileText className="h-3.5 w-3.5 text-[#E5C378]" />
                                          </div>
                                          <div className="min-w-0">
                                            <p
                                              title={doc.original_filename}
                                              className="truncate font-medium text-white"
                                            >
                                              {doc.original_filename}
                                            </p>
                                            <p className="mt-0.5 text-[11px] text-[#8E95A0] tabular-nums">
                                              {formatFileSize(
                                                doc.file_size_bytes
                                              )}{" "}
                                              · Загружен{" "}
                                              {formatDocumentDate(
                                                doc.created_at
                                              )}
                                            </p>
                                          </div>
                                        </div>

                                        {isConfirmingDelete ? (
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              disabled={
                                                deleteDocMutation.isPending
                                              }
                                              onClick={() =>
                                                handleDeleteDocument(doc.id)
                                              }
                                              className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                                            >
                                              {deleteDocMutation.isPending
                                                ? "..."
                                                : "Удалить"}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={
                                                deleteDocMutation.isPending
                                              }
                                              onClick={() =>
                                                setConfirmDeleteDocId(null)
                                              }
                                              className="rounded px-2 py-1 text-[11px] text-[#D1D5DB] hover:bg-[#262D35]"
                                            >
                                              Отмена
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setConfirmDeleteDocId(doc.id)
                                            }
                                            aria-label={`Удалить документ ${doc.original_filename}`}
                                            title="Удалить PDF-документ"
                                            className="rounded-[5px] border border-[#262D35] bg-[#161B21] p-1.5 text-[#8E95A0] hover:border-rose-500/50 hover:text-rose-300 transition-colors shrink-0 cursor-pointer"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        )}
                                      </div>

                                      {doc.is_file_available ? (
                                        <button
                                          type="button"
                                          disabled={isDownloading}
                                          onClick={() =>
                                            handleDownloadDocument(doc)
                                          }
                                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-[5px] border border-[#7C5A20]/60 bg-[#1E190E] px-2.5 py-1.5 text-[11px] font-medium text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                                        >
                                          {isDownloading ? (
                                            <>
                                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                              <span>Загрузка PDF...</span>
                                            </>
                                          ) : (
                                            <>
                                              <Download className="h-3.5 w-3.5" />
                                              <span>Открыть / Скачать PDF</span>
                                            </>
                                          )}
                                        </button>
                                      ) : (
                                        <p className="rounded-[5px] border border-[#21262F] bg-[#0E1215] px-2.5 py-1.5 text-[11px] italic text-[#8E95A0]">
                                          Файл очищен по сроку хранения, данные
                                          сохранены в карточке
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Развернутая сетка тарифов организатора */}
                          <div className="border-t border-[#21262F] pt-4">
                            <div className="mb-3 flex items-center justify-between">
                              <span className="font-serif italic text-xs font-semibold tracking-wide text-[#E5C378]">
                                Тарифная сетка и условия участия
                              </span>
                            </div>

                            {activeEvent.tariffs.length === 0 ? (
                              <div className="rounded-[8px] border border-[#262D35] bg-[#12161A] p-4 text-center text-xs text-[#8E95A0]">
                                Тарифы ещё не добавлены. Заполните их вручную
                                через «Редактировать» или загрузите PDF ниже.
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {activeEvent.tariffs.map((t) => {
                                  const isFree = t.price === 0;
                                  const isOnRequest = t.price === null;

                                  return (
                                    <div
                                      key={t.tariff_id}
                                      className="rounded-[8px] border border-[#262D35] bg-[#12161A] p-3.5 transition-colors duration-150 hover:border-[#3E4957]"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <h4 className="font-serif text-sm font-semibold text-white">
                                            {t.tariff_name}
                                          </h4>
                                          <span className="mt-0.5 inline-block text-[11px] text-[#8E95A0] font-serif italic">
                                            Роль:{" "}
                                            {ROLE_BADGE_LABELS[
                                              t.participation_role
                                            ] || t.participation_role}
                                          </span>
                                        </div>

                                        <Badge
                                          variant={
                                            t.participation_role === "speaker"
                                              ? "ebGold"
                                              : t.participation_role ===
                                                  "sponsor"
                                                ? "ebRose"
                                                : "ebBlue"
                                          }
                                          className="text-[11px] shrink-0"
                                        >
                                          {ROLE_BADGE_LABELS[
                                            t.participation_role
                                          ] || t.participation_role}
                                        </Badge>
                                      </div>

                                      {/* Стоимость */}
                                      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-[#1F252D] pt-2 tabular-nums">
                                        <span
                                          className={cn(
                                            "font-sans text-base font-bold",
                                            isFree
                                              ? "text-[#34D399]"
                                              : isOnRequest
                                                ? "text-[#E59837]"
                                                : "text-white"
                                          )}
                                        >
                                          {formatRub(t.price)}
                                        </span>

                                        <span className="text-xs text-[#8E95A0] font-serif italic">
                                          {isFree
                                            ? "Бесплатное участие"
                                            : isOnRequest
                                              ? "Требуется уточнение стоимости"
                                              : t.is_vat_included
                                                ? "Итого с НДС"
                                                : "Базовый тариф"}
                                        </span>
                                      </div>

                                      {/* Что входит в тариф */}
                                      {t.included_benefits && (
                                        <div className="mt-2.5 rounded-[4px] border border-[#262D35]/70 bg-[#161B21] p-2 text-xs text-[#8E95A0] leading-relaxed">
                                          <div className="flex items-center gap-1 font-semibold text-[#D1D5DB] text-[11px] mb-0.5">
                                            <Check
                                              className="h-3 w-3 text-[#34D399]"
                                              strokeWidth={2}
                                            />
                                            <span>Включено в пакет:</span>
                                          </div>
                                          <p>{t.included_benefits}</p>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* Полный регламент (сворачиваемый блок) */}
                          {eventDetail?.full_regulation_markdown && (
                            <div className="border-t border-[#21262F] pt-4">
                              <button
                                type="button"
                                onClick={() =>
                                  setIsRegulationOpen((prev) => !prev)
                                }
                                aria-expanded={isRegulationOpen}
                                className="flex w-full items-center justify-between gap-2 rounded-[8px] border border-[#262D35] bg-[#12161A] px-3 py-2 text-left text-xs transition-colors hover:border-[#7C5A20] cursor-pointer"
                              >
                                <span className="font-serif italic font-semibold text-[#E5C378]">
                                  Регламент и программа (
                                  {eventDetail.full_regulation_markdown.length}{" "}
                                  симв.)
                                </span>
                                <ChevronDown
                                  className={cn(
                                    "h-4 w-4 text-[#8E95A0] transition-transform duration-150",
                                    isRegulationOpen && "rotate-180 text-[#E5C378]"
                                  )}
                                />
                              </button>
                              {isRegulationOpen && (
                                <div className="mt-2 max-h-[320px] overflow-y-auto rounded-[8px] border border-[#262D35] bg-[#0E1215] p-3 text-xs leading-relaxed text-[#D1D5DB] whitespace-pre-wrap scrollbar-thin">
                                  {eventDetail.full_regulation_markdown}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="border-t border-[#21262F] bg-[#12161A] p-4 flex flex-col gap-2">
                        <AnimatePresence initial={false}>
                          {isRefreshing && (
                            <motion.div
                              key="event-refresh-progress"
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="overflow-hidden"
                            >
                              <div className="mb-1.5 rounded-[8px] border border-[#262D35] bg-[#0E1116] px-3 py-2 space-y-1.5">
                                <RotatingStatusText
                                  active={isRefreshing}
                                  steps={[
                                    "Загружаем актуальную страницу с первоисточника...",
                                    "Сверяем хэш и анализируем изменения через ИИ...",
                                    "Обновляем тарифы и регламент в базе...",
                                  ]}
                                  intervalMs={2600}
                                />
                                <GoldShimmerBar
                                  active={isRefreshing}
                                  size="thin"
                                  tone="gold"
                                />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <div className="flex flex-col sm:flex-row items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={
                              !safeWebsiteUrl ||
                              isRefreshing ||
                              archiveMutation.isPending
                            }
                            onClick={handleRefreshFromSite}
                            title={
                              safeWebsiteUrl
                                ? "Проверить изменения на сайте и обновить карточку"
                                : "У мероприятия нет ссылки на сайт"
                            }
                            className="w-full sm:flex-1 h-9 border-[#262D35] bg-[#161B21] text-xs font-medium text-[#D1D5DB] hover:border-[#E5C378] hover:text-[#E5C378] hover:bg-[#1E252E] transition-all"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 text-[#E5C378] ${isRefreshing ? "animate-spin" : ""}`}
                            />
                            <span>
                              {isRefreshing
                                ? "Обновление в фоне..."
                                : "Обновить с сайта"}
                            </span>
                          </Button>

                          {confirmArchive ? (
                            <div className="w-full sm:w-auto flex items-center justify-between gap-1.5 rounded-[6px] border border-rose-500/40 bg-rose-950/30 px-2.5 h-9 text-xs shrink-0">
                              <span className="text-rose-200 whitespace-nowrap">
                                Убрать в архив?
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={archiveMutation.isPending}
                                  onClick={handleConfirmArchive}
                                  className="rounded px-2 py-0.5 font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 transition-colors"
                                >
                                  {archiveMutation.isPending ? "..." : "Да"}
                                </button>
                                <button
                                  type="button"
                                  disabled={archiveMutation.isPending}
                                  onClick={() => setConfirmArchive(false)}
                                  className="rounded px-2 py-0.5 text-[#D1D5DB] hover:bg-[#262D35] transition-colors"
                                >
                                  Нет
                                </button>
                              </div>
                            </div>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                refreshMutation.isPending ||
                                archiveMutation.isPending
                              }
                              onClick={() => setConfirmArchive(true)}
                              className="w-full sm:w-auto h-9 border-[#262D35] bg-[#161B21] text-xs font-medium text-[#8E95A0] hover:border-rose-500/50 hover:text-rose-300 hover:bg-rose-950/20 transition-all shrink-0"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              <span>В архив</span>
                            </Button>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setIsEnrichModalOpen(true)}
                            className="w-full sm:w-auto h-9 border-[#262D35] bg-[#161B21] text-xs font-medium text-[#D1D5DB] hover:border-[#E5C378] hover:text-[#E5C378] hover:bg-[#1E252E] transition-all shrink-0"
                          >
                            <Upload className="h-3.5 w-3.5 text-[#E5C378]" />
                            <span>Обогатить из PDF / ссылки</span>
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleCopySummary}
                            className="w-full flex-1 h-9 border-[#7C5A20]/60 bg-[#1E190E] text-xs font-serif italic text-[#E5C378] hover:border-[#E5C378] hover:bg-[#261E0F] hover:text-white hover:shadow-[0_0_10px_rgba(229,195,120,0.2)] transition-all"
                          >
                            {copied ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#34D399]" />
                                <span>Описание скопировано в буфер</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 text-[#E5C378]" />
                                <span>Скопировать описание и тарифы</span>
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </motion.aside>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {activeEvent && (
        <EventImportModal
          isOpen={isEnrichModalOpen}
          onClose={() => setIsEnrichModalOpen(false)}
          targetEventId={activeEvent.event_id}
          initialSourceUrl={safeWebsiteUrl}
          initialEventTitle={activeEvent.canonical_title}
        />
      )}
    </>
  );
}
