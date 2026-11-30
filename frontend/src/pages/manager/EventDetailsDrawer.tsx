import * as React from "react";
import { createPortal } from "react-dom";
import {
  X,
  Check,
  Copy,
  ExternalLink,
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
import { AiProgressBar, AiStatusText } from "@/components/ui/ai-shimmer-bar";
import { SimpleMarkdown } from "@/components/ui/simple-markdown";
import { StatusDot } from "@/components/ui/status-dot";
import { EventFieldsEditorForm } from "./EventFieldsEditorForm";
import { EventImportModal } from "./EventImportModal";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  FORMAT_LABELS,
  ROLE_BADGE_LABELS,
  formatDateRange,
  formatEventCountdown,
  formatEventDateUnified,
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
 * Паспорт площадки (Slide-over Drawer) в эстетике «Травертин и Кортен» (Light + Dark)
 * с плавным 60 FPS blur-scrim, стеклянными шапкой/футером, PDF-документами и попольным редактором.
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
  const [isFooterInteractive, setIsFooterInteractive] = React.useState(false);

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
    setIsFooterInteractive(false);

    if (!isOpen) return;
    const readyTimer = window.setTimeout(() => {
      setIsFooterInteractive(true);
    }, 340);
    return () => window.clearTimeout(readyTimer);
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
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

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
    (isPollingRefresh &&
      (refreshStatus?.status === "queued" ||
        refreshStatus?.status === "running"));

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

  const dateLine = activeEvent
    ? formatEventDateUnified(activeEvent.start_date, activeEvent.end_date)
    : "";
  const countdown = activeEvent
    ? formatEventCountdown(activeEvent.start_date, activeEvent.end_date)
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
            <motion.div
              key="event-details-drawer-root"
              role="dialog"
              aria-modal="true"
              exit={{ pointerEvents: "none" }}
              className="fixed inset-0 z-[9999] flex justify-end"
            >
              {/* Плавный 60 FPS blur-scrim (начинается с 0.001, чтобы размытие включалось с первого кадра) */}
              <motion.div
                initial={{ opacity: 0.001 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => {
                  if (!updateMutation.isPending) onClose();
                }}
                className="ex-scrim-drawer fixed inset-0"
              />

              {/* Панель шторки */}
              <motion.aside
                key="drawer-panel"
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ duration: 0.24, delay: 0.02, ease: [0.22, 1, 0.36, 1] }}
                className={cn(
                  "relative z-10 flex h-full w-full flex-col border-l",
                  isEditing ? "max-w-[660px]" : "max-w-[540px]"
                )}
                style={{
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-primary)",
                  borderColor: "var(--border-control)",
                  boxShadow: "var(--shadow-drawer)",
                }}
              >
                {!activeEvent ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                    <div
                      className="h-6 w-6 rounded-full border-2 animate-spin"
                      style={{
                        borderColor: "var(--border-control)",
                        borderTopColor: "var(--accent)",
                      }}
                    />
                    <p
                      className="mt-3 text-xs"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Загрузка карточки площадки…
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Стеклянная шапка */}
                    <div
                      className="ex-glass-bar relative z-20 shrink-0 border-b px-5 py-4"
                      style={{ borderColor: "var(--border-hairline)" }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <span style={{ color: "var(--ink-muted)" }}>
                              {isEditing
                                ? "Редактирование площадки"
                                : `Карточка площадки · ${formatLabel}`}
                            </span>
                            {activeEvent.data_status === "needs_enrichment" ? (
                              <span
                                className="inline-flex items-center gap-1.5 font-medium"
                                style={{ color: "var(--dot-warning)" }}
                              >
                                <StatusDot tone="warning" size="sm" />
                                <span>Нужны данные</span>
                              </span>
                            ) : activeEvent.data_status === "ready" ? (
                              <span
                                className="inline-flex items-center gap-1.5 font-medium"
                                style={{ color: "var(--ink-secondary)" }}
                              >
                                <StatusDot tone="success" size="sm" />
                                <span>Готово к КП</span>
                              </span>
                            ) : null}
                          </div>

                          <h2
                            className="mt-1 text-base font-semibold leading-snug"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {activeEvent.canonical_title}
                          </h2>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isEditing && (
                            <button
                              type="button"
                              disabled={isDetailLoading || !eventDetail}
                              onClick={() => setIsEditing(true)}
                              className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45"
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
                            className="ex-control ex-focus-ring flex h-8 w-8 items-center justify-center cursor-pointer disabled:opacity-45"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            <X className="h-4 w-4" strokeWidth={1.85} />
                          </button>
                        </div>
                      </div>

                      {!isEditing && countdown && priceSummary && (
                        <div className="mt-3 space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                            <div>
                              <span
                                className="font-semibold"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {dateLine}
                              </span>
                              <span style={{ color: "var(--ink-muted)" }}>
                                {" "}
                                · {countdown.countdownLabel} ·{" "}
                                {countdown.durationText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyAddress(
                                    activeEvent.is_online
                                      ? "Онлайн"
                                      : `${activeEvent.city || ""}${activeEvent.venue ? `, ${activeEvent.venue}` : ""}`.trim()
                                  )
                                }
                                className="ex-action-soft inline-flex min-w-[100px] items-center justify-center gap-1 px-2 py-0.5 text-xs font-medium cursor-pointer"
                              >
                                {copiedAddress ? (
                                  <>
                                    <Check
                                      className="h-3 w-3"
                                      style={{ color: "var(--dot-success)" }}
                                    />
                                    <span>Скопировано</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Адрес</span>
                                  </>
                                )}
                              </button>

                              {safeWebsiteUrl && (
                                <a
                                  href={safeWebsiteUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ex-action-soft inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium"
                                >
                                  <span>Сайт</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>

                          <div
                            className="space-y-1.5 border-t pt-2.5 tabular-nums"
                            style={{
                              borderColor: "var(--border-hairline)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            <div className="leading-snug">
                              {locationLabel}
                              {activeEvent.venue
                                ? ` · ${activeEvent.venue}`
                                : ""}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <span>
                                Тарифов:{" "}
                                <strong style={{ color: "var(--ink-primary)" }}>
                                  {activeEvent.tariffs.length}
                                </strong>
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Порог:{" "}
                                <strong style={{ color: "var(--ink-primary)" }}>
                                  {priceSummary.label}
                                </strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Тело шторки */}
                    <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs scrollbar-thin ex-scroll-stable">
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
                            <div
                              className="rounded-[8px] border p-3.5 space-y-2"
                              style={{
                                backgroundColor: "var(--accent-soft)",
                                borderColor: "var(--border-control)",
                              }}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className="inline-flex items-center gap-1.5 font-semibold"
                                  style={{ color: "var(--dot-warning)" }}
                                >
                                  <StatusDot tone="warning" size="sm" />
                                  <span>Недостающие данные</span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {eventDetail && (
                                    <button
                                      type="button"
                                      onClick={() => setIsEditing(true)}
                                      className="ex-control px-2 py-0.5 text-xs font-medium cursor-pointer"
                                    >
                                      Заполнить
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setIsEnrichModalOpen(true)}
                                    className="ex-control px-2 py-0.5 text-xs font-medium cursor-pointer"
                                  >
                                    PDF / URL
                                  </button>
                                </div>
                              </div>
                              {combinedMissingNotes.length > 0 ? (
                                <ul
                                  className="list-disc pl-4 space-y-0.5"
                                  style={{ color: "var(--ink-secondary)" }}
                                >
                                  {combinedMissingNotes.map((w) => (
                                    <li key={w}>{w}</li>
                                  ))}
                                </ul>
                              ) : (
                                <p style={{ color: "var(--ink-secondary)" }}>
                                  Загрузите PDF-брошюру или заполните тарифы
                                  вручную, чтобы перевести площадку в статус
                                  «Готово к КП».
                                </p>
                              )}
                            </div>
                          )}

                          {/* Концепция и темы */}
                          <section className="space-y-2">
                            <div
                              className="font-semibold"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              Концепция и аудитория
                            </div>
                            <p
                              className="leading-relaxed"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              {activeEvent.summary}
                            </p>
                            {activeEvent.themes.length > 0 && (
                              <p style={{ color: "var(--ink-muted)" }}>
                                {activeEvent.themes.join(" · ")}
                              </p>
                            )}
                          </section>

                          {/* PDF-документы */}
                          <section
                            className="border-t pt-4 space-y-2.5"
                            style={{ borderColor: "var(--border-hairline)" }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="font-semibold"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                PDF-документы ({activeEvent.documents.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => setIsEnrichModalOpen(true)}
                                className="ex-action-soft inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium cursor-pointer"
                              >
                                <Upload className="h-3 w-3" />
                                <span>Загрузить PDF</span>
                              </button>
                            </div>

                            {activeEvent.documents.length === 0 ? (
                              <div
                                className="rounded-[8px] border border-dashed px-3 py-3 text-center"
                                style={{
                                  borderColor: "var(--border-control)",
                                  color: "var(--ink-muted)",
                                }}
                              >
                                PDF-брошюры и прайсы пока не прикреплены.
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
                                      className="rounded-[8px] border p-3 space-y-2"
                                      style={{
                                        backgroundColor: "var(--bg-hover)",
                                        borderColor: "var(--border-hairline)",
                                      }}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2.5 min-w-0">
                                          <FileText
                                            className="mt-0.5 h-4 w-4 shrink-0"
                                            style={{ color: "var(--accent)" }}
                                            strokeWidth={1.75}
                                          />
                                          <div className="min-w-0">
                                            <p
                                              title={doc.original_filename}
                                              className="truncate font-medium"
                                              style={{
                                                color: "var(--ink-primary)",
                                              }}
                                            >
                                              {doc.original_filename}
                                            </p>
                                            <p
                                              className="mt-0.5 tabular-nums"
                                              style={{
                                                color: "var(--ink-muted)",
                                              }}
                                            >
                                              {formatFileSize(
                                                doc.file_size_bytes
                                              )}{" "}
                                              ·{" "}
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
                                              className="rounded-[5px] px-2 py-1 text-xs font-semibold text-white cursor-pointer"
                                              style={{
                                                backgroundColor:
                                                  "var(--dot-danger)",
                                              }}
                                            >
                                              Удалить
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setConfirmDeleteDocId(null)
                                              }
                                              className="ex-btn-ghost px-2 py-1 text-xs cursor-pointer"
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
                                            className="ex-btn-ghost p-1.5 cursor-pointer"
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
                                          className="ex-control inline-flex h-8 w-full items-center justify-center gap-1.5 text-xs font-medium cursor-pointer disabled:opacity-45"
                                        >
                                          {isDownloading ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <Download className="h-3.5 w-3.5" />
                                          )}
                                          <span>
                                            {isDownloading
                                              ? "Загрузка PDF…"
                                              : "Открыть / Скачать PDF"}
                                          </span>
                                        </button>
                                      ) : (
                                        <p
                                          style={{ color: "var(--ink-muted)" }}
                                        >
                                          Файл очищен по сроку хранения, данные
                                          сохранены в карточке.
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </section>

                          {/* Тарифная сетка */}
                          <section
                            className="border-t pt-4 space-y-2.5"
                            style={{ borderColor: "var(--border-hairline)" }}
                          >
                            <div
                              className="font-semibold"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              Тарифная сетка
                            </div>

                            {activeEvent.tariffs.length === 0 ? (
                              <div
                                className="rounded-[8px] border p-4 text-center"
                                style={{
                                  borderColor: "var(--border-hairline)",
                                  color: "var(--ink-muted)",
                                }}
                              >
                                Тарифы не добавлены. Заполните их через
                                «Редактировать» или загрузите PDF.
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {activeEvent.tariffs.map((t) => {
                                  const isFree = t.price === 0;
                                  const isOnRequest = t.price === null;

                                  return (
                                    <div
                                      key={t.tariff_id}
                                      className="rounded-[8px] border p-3.5 space-y-2"
                                      style={{
                                        backgroundColor: "var(--bg-hover)",
                                        borderColor: "var(--border-hairline)",
                                      }}
                                    >
                                      <div className="flex items-baseline justify-between gap-2">
                                        <h4
                                          className="font-semibold"
                                          style={{ color: "var(--ink-primary)" }}
                                        >
                                          {t.tariff_name}
                                        </h4>
                                        <span
                                          className="shrink-0"
                                          style={{ color: "var(--ink-muted)" }}
                                        >
                                          {ROLE_BADGE_LABELS[
                                            t.participation_role
                                          ] || t.participation_role}
                                        </span>
                                      </div>

                                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                                        <span
                                          className="text-sm font-bold"
                                          style={{
                                            color: isFree
                                              ? "var(--dot-success)"
                                              : isOnRequest
                                                ? "var(--dot-warning)"
                                                : "var(--ink-primary)",
                                          }}
                                        >
                                          {formatRub(t.price)}
                                        </span>
                                        <span
                                          style={{ color: "var(--ink-muted)" }}
                                        >
                                          {isFree
                                            ? "Бесплатно"
                                            : isOnRequest
                                              ? "По запросу"
                                              : t.is_vat_included
                                                ? "с НДС"
                                                : "Базовый тариф"}
                                        </span>
                                      </div>

                                      {t.included_benefits && (
                                        <p
                                          className="leading-relaxed border-t pt-2"
                                          style={{
                                            borderColor:
                                              "var(--border-hairline)",
                                            color: "var(--ink-secondary)",
                                          }}
                                        >
                                          {t.included_benefits}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </section>

                          {/* Полный регламент (CSS-аккордеон) */}
                          {eventDetail?.full_regulation_markdown && (
                            <section
                              className="border-t pt-4"
                              style={{ borderColor: "var(--border-hairline)" }}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setIsRegulationOpen((prev) => !prev)
                                }
                                aria-expanded={isRegulationOpen}
                                className="ex-action-soft flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium cursor-pointer"
                              >
                                <span>Регламент и программа</span>
                                <ChevronDown
                                  className={cn(
                                    "h-3.5 w-3.5 transition-transform duration-200",
                                    isRegulationOpen && "rotate-180"
                                  )}
                                  style={{ color: "var(--ink-muted)" }}
                                />
                              </button>

                              <div
                                className="ex-acc"
                                data-open={isRegulationOpen}
                              >
                                <div className="ex-acc-inner">
                                  <div
                                    className="mt-2 max-h-[340px] overflow-y-auto rounded-[8px] border p-3.5 scrollbar-thin"
                                    style={{
                                      backgroundColor: "var(--bg-hover)",
                                      borderColor: "var(--border-hairline)",
                                    }}
                                  >
                                    <SimpleMarkdown
                                      content={
                                        eventDetail.full_regulation_markdown
                                      }
                                    />
                                  </div>
                                </div>
                              </div>
                            </section>
                          )}
                        </>
                      )}
                    </div>

                    {/* Стеклянный футер действий (защита от случайного проклика при открытии шторки) */}
                    {!isEditing && (
                      <div
                        className={cn(
                          "ex-glass-bar shrink-0 border-t px-5 py-3.5 space-y-2.5",
                          !isFooterInteractive && "pointer-events-none"
                        )}
                        style={{ borderColor: "var(--border-hairline)" }}
                      >
                        <div className="ex-acc" data-open={isRefreshing}>
                          <div className="ex-acc-inner">
                            <div
                              className="mb-1 rounded-[6px] border px-3 py-2 space-y-1.5"
                              style={{
                                backgroundColor: "var(--bg-surface)",
                                borderColor: "var(--border-hairline)",
                              }}
                            >
                              <AiStatusText
                                active={isRefreshing}
                                steps={[
                                  "Загружаем страницу с первоисточника…",
                                  "Сверяем изменения через ИИ…",
                                  "Обновляем тарифы и регламент…",
                                ]}
                                intervalMs={2600}
                              />
                              <AiProgressBar active={isRefreshing} size="thin" />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={
                              !safeWebsiteUrl ||
                              isRefreshing ||
                              archiveMutation.isPending
                            }
                            onClick={handleRefreshFromSite}
                            className="ex-control ex-focus-ring inline-flex h-8 flex-1 items-center justify-center gap-1.5 px-3 text-xs font-medium cursor-pointer disabled:opacity-45"
                          >
                            <RefreshCw
                              className={cn(
                                "h-3.5 w-3.5",
                                isRefreshing && "animate-spin"
                              )}
                            />
                            <span>
                              {isRefreshing ? "Обновление…" : "Обновить с сайта"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setIsEnrichModalOpen(true)}
                            className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            <span>Обогатить</span>
                          </button>

                          {confirmArchive ? (
                            <div className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2 text-xs"
                              style={{ borderColor: "var(--dot-danger)" }}
                            >
                              <span style={{ color: "var(--dot-danger)" }}>
                                В архив?
                              </span>
                              <button
                                type="button"
                                disabled={archiveMutation.isPending}
                                onClick={handleConfirmArchive}
                                className="rounded px-2 py-0.5 font-semibold text-white cursor-pointer"
                                style={{ backgroundColor: "var(--dot-danger)" }}
                              >
                                Да
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmArchive(false)}
                                className="ex-btn-ghost px-1.5 py-0.5 cursor-pointer"
                              >
                                Нет
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                refreshMutation.isPending ||
                                archiveMutation.isPending
                              }
                              onClick={() => setConfirmArchive(true)}
                              className="ex-btn-ghost ex-focus-ring inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <Archive className="h-3.5 w-3.5" />
                              <span>Архив</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleCopySummary}
                          className="ex-btn-cta ex-focus-ring inline-flex h-9 w-full items-center justify-center gap-1.5 px-3 text-xs font-semibold cursor-pointer"
                        >
                          {copied ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>Описание скопировано</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Скопировать описание и тарифы</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </motion.aside>
            </motion.div>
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
