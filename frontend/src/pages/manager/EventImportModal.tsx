import * as React from "react";
import {
  X,
  Upload,
  FileText,
  Link2,
  AlignLeft,
  Layers,
  PenLine,
  Loader2,
  CheckCircle2,
  Check,
  AlertCircle,
  Trash2,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  useCreateEventManualMutation,
  useUploadEventPdfMutation,
} from "@/api/queries";
import type { EventCreateManualIn, EventUploadOut } from "@/api/types";
import { AiProgressBar } from "@/components/ui/ai-shimmer-bar";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { StatusDot } from "@/components/ui/status-dot";
import { pluralizeRu } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { EventFieldsEditorForm } from "./EventFieldsEditorForm";

interface EventImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetEventId?: number | null;
  initialSourceUrl?: string | null;
  initialEventTitle?: string | null;
  initialFile?: File | null;
  onSuccess?: (result: EventUploadOut) => void;
  onOpenEventDetails?: (eventId: number) => void;
}

type SourceTab = "pdf" | "url" | "text" | "all" | "manual";

interface TextTemplate {
  id: string;
  label: string;
  snippet: string;
}

const TEXT_TEMPLATES: TextTemplate[] = [
  {
    id: "tariffs",
    label: "+ Тарифы участия",
    snippet:
      "Тарифы участия:\n- Посетитель (Standard): ___ руб.\n- Спикер / Партнёр: ___ руб.\n- Выставочный стенд: ___ руб.\nЧто включено: ",
  },
  {
    id: "program",
    label: "+ Даты и площадка",
    snippet:
      "Мероприятие: \nДаты проведения: __–__.__.2026\nГород и площадка: \nКлючевые темы и аудитория: ",
  },
  {
    id: "terms",
    label: "+ Условия спикера / стенда",
    snippet:
      "Условия для спикера / экспонента:\n- Длительность слота: ___ мин\n- Требования к заявке / дедлайн: \n- Бонусы и проходки для команды: ",
  },
];

const PIPELINE_STEPS = [
  { id: 1, label: "Подготовка и чтение материалов" },
  { id: 2, label: "Извлечение структуры и тарифов" },
  { id: 3, label: "Сохранение карточки мероприятия" },
];

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function EventImportModal({
  isOpen,
  onClose,
  targetEventId = null,
  initialSourceUrl = null,
  initialEventTitle = null,
  initialFile = null,
  onSuccess,
  onOpenEventDetails,
}: EventImportModalProps) {
  const uploadMutation = useUploadEventPdfMutation();
  const createManualMutation = useCreateEventManualMutation();

  const [activeTab, setActiveTab] = React.useState<SourceTab>("pdf");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = React.useState("");
  const [rawText, setRawText] = React.useState("");
  const [isDragging, setIsDragging] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [uploadResult, setUploadResult] = React.useState<EventUploadOut | null>(
    null
  );
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const textAreaRef = React.useRef<HTMLTextAreaElement>(null);

  const isBusy = uploadMutation.isPending || createManualMutation.isPending;
  const allowManualTab = targetEventId == null;

  React.useEffect(() => {
    if (!isOpen) return;
    const trimmedInitialUrl = initialSourceUrl?.trim() || "";
    setSelectedFile(initialFile ?? null);
    setSourceUrl(trimmedInitialUrl);
    setRawText("");
    setFormError(null);
    setUploadResult(null);
    setIsDragging(false);
    setElapsedSeconds(0);

    if (initialFile) {
      setActiveTab("pdf");
    } else if (trimmedInitialUrl) {
      setActiveTab("url");
    } else {
      setActiveTab("pdf");
    }
  }, [isOpen, initialSourceUrl, initialFile, targetEventId]);

  React.useEffect(() => {
    if (!uploadMutation.isPending) {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [uploadMutation.isPending]);

  const trimmedUrl = sourceUrl.trim();
  const trimmedText = rawText.trim();
  const hasPdf = Boolean(selectedFile);
  const hasUrl = trimmedUrl.length > 0;
  const isUrlValid = hasUrl && isValidHttpUrl(trimmedUrl);
  const hasText = trimmedText.length > 0;
  const filledSourcesCount = [hasPdf, hasUrl, hasText].filter(Boolean).length;

  const activePipelineStep = !uploadMutation.isPending
    ? 0
    : elapsedSeconds < 2
      ? 1
      : elapsedSeconds < 8
        ? 2
        : 3;

  const acceptFile = (file: File | null | undefined) => {
    if (!file) return;
    setFormError(null);
    setUploadResult(null);
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setFormError("Поддерживаются только файлы формата PDF (.pdf).");
      return;
    }
    if (file.size === 0) {
      setFormError("Выбранный PDF-файл пуст.");
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isBusy) return;
    acceptFile(e.dataTransfer.files?.[0]);
  };

  const handleInsertTemplate = (snippet: string) => {
    setFormError(null);
    setRawText((prev) => {
      const cleanPrev = prev.trimEnd();
      return cleanPrev ? `${cleanPrev}\n\n${snippet}` : snippet;
    });
    window.requestAnimationFrame(() => {
      textAreaRef.current?.focus();
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setUploadResult(null);

    if (!selectedFile && !trimmedUrl && !trimmedText) {
      setFormError(
        "Прикрепите PDF-брошюру, укажите URL страницы или вставьте текстовый регламент."
      );
      return;
    }

    if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      setFormError(
        "Укажите корректный URL с протоколом http:// или https://."
      );
      return;
    }

    try {
      const result = await uploadMutation.mutateAsync({
        file: selectedFile,
        source_url: trimmedUrl || null,
        raw_text: trimmedText || null,
        event_id: targetEventId ?? null,
      });
      setUploadResult(result);
      toast.success(
        `Площадка «${result.canonical_title}» сохранена (${result.tariffs_count} ${pluralizeRu(result.tariffs_count, ["тариф", "тарифа", "тарифов"])})`
      );
      onSuccess?.(result);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Не удалось импортировать материалы мероприятия.";
      setFormError(message);
      toast.error(message);
    }
  };

  const handleManualCreate = async (payload: EventCreateManualIn) => {
    try {
      const created = await createManualMutation.mutateAsync(payload);
      toast.success(
        `Площадка «${created.canonical_title}» создана (${created.tariffs.length} ${pluralizeRu(created.tariffs.length, ["тариф", "тарифа", "тарифов"])})`
      );
      onClose();
      onOpenEventDetails?.(created.event_id);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Не удалось создать карточку мероприятия.";
      toast.error(message);
      throw err;
    }
  };

  const tabs: Array<{
    id: SourceTab;
    label: string;
    icon: React.ReactNode;
    isFilled: boolean;
    badgeText?: string;
  }> = [
    {
      id: "pdf",
      label: "PDF-документ",
      icon: <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      isFilled: hasPdf,
    },
    {
      id: "url",
      label: "По ссылке",
      icon: <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      isFilled: isUrlValid,
    },
    {
      id: "text",
      label: "Из текста",
      icon: <AlignLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      isFilled: hasText,
    },
    {
      id: "all",
      label: "Всё вместе",
      icon: <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
      isFilled: filledSourcesCount > 0,
      badgeText: filledSourcesCount > 0 ? `${filledSourcesCount}/3` : undefined,
    },
    ...(allowManualTab
      ? [
          {
            id: "manual" as const,
            label: "Вручную",
            icon: <PenLine className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />,
            isFilled: false,
          },
        ]
      : []),
  ];

  const renderPdfField = (compact: boolean) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor="event-import-file"
          className="block text-xs font-medium"
          style={{ color: "var(--ink-secondary)" }}
        >
          PDF-брошюра или регламент
        </label>
        {selectedFile && (
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--dot-success)" }}
          >
            <StatusDot tone="success" size="sm" />
            <span>Прикреплён</span>
          </span>
        )}
      </div>

      {selectedFile ? (
        <div
          className="rounded-[8px] border p-3.5 text-xs"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border"
                style={{
                  borderColor: "var(--border-control)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--accent)",
                }}
              >
                <FileText className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <p
                  className="truncate font-semibold"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {selectedFile.name}
                </p>
                <p
                  className="mt-0.5 text-xs tabular-nums"
                  style={{ color: "var(--ink-muted)" }}
                >
                  PDF-документ · {formatFileSize(selectedFile.size)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="ex-control ex-focus-ring inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45"
                style={{ color: "var(--ink-primary)" }}
                title="Заменить PDF-файл"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                <span>Заменить</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setSelectedFile(null)}
                aria-label="Убрать PDF-файл"
                className="ex-control ex-focus-ring flex h-7 w-7 items-center justify-center hover:text-[var(--dot-danger)] cursor-pointer disabled:opacity-45"
                style={{ color: "var(--ink-muted)" }}
                title="Убрать файл"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isBusy) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!isBusy) {
              fileInputRef.current?.click();
            }
          }}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !isBusy) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={cn(
            "ex-focus-ring flex cursor-pointer flex-col items-center justify-center rounded-[8px] border border-dashed px-4 text-center transition-colors duration-150",
            compact ? "py-5" : "py-9"
          )}
          style={{
            borderColor: isDragging
              ? "var(--accent)"
              : "var(--border-control)",
            backgroundColor: isDragging
              ? "var(--accent-soft)"
              : "var(--bg-surface)",
          }}
        >
          <div
            className="flex h-10 w-10 items-center justify-center rounded-full"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <Upload className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <p
            className="mt-2.5 text-xs font-medium"
            style={{ color: "var(--ink-primary)" }}
          >
            Перетащите PDF сюда или{" "}
            <span
              className="underline underline-offset-2"
              style={{ color: "var(--accent)" }}
            >
              выберите файл
            </span>
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--ink-muted)" }}>
            Брошюры, медиакиты, прайс-листы и регламенты участия (.pdf)
          </p>
        </div>
      )}
    </div>
  );

  const renderUrlField = () => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor="event-import-url"
          className="block text-xs font-medium"
          style={{ color: "var(--ink-secondary)" }}
        >
          Ссылка на страницу события (URL)
        </label>
        {hasUrl && (
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium"
            style={{
              color: isUrlValid ? "var(--dot-success)" : "var(--dot-warning)",
            }}
          >
            <StatusDot tone={isUrlValid ? "success" : "warning"} size="sm" />
            <span>
              {isUrlValid
                ? "Ссылка корректна"
                : "Укажите ссылку с http:// или https://"}
            </span>
          </span>
        )}
      </div>
      <div className="relative">
        <Link2
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
          style={{ color: "var(--ink-muted)" }}
          strokeWidth={1.75}
        />
        <input
          id="event-import-url"
          name="source_url"
          type="url"
          aria-label="Ссылка на страницу события (URL)"
          value={sourceUrl}
          disabled={isBusy}
          onChange={(e) => {
            setSourceUrl(e.target.value);
            setFormError(null);
          }}
          placeholder="https://forum-example.ru/program"
          className="ex-input h-9 w-full pl-8 pr-8 text-xs"
          style={
            hasUrl && !isUrlValid
              ? { borderColor: "var(--dot-warning)" }
              : undefined
          }
        />
        {hasUrl && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setSourceUrl("")}
            aria-label="Очистить URL"
            className="ex-focus-ring absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 transition-colors hover:text-[var(--ink-primary)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  const renderTextField = (rows: number) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor="event-import-text"
          className="block text-xs font-medium"
          style={{ color: "var(--ink-secondary)" }}
        >
          Текстовый конспект, программа или прайс
        </label>
        {hasText && (
          <span
            className="text-xs tabular-nums"
            style={{ color: "var(--ink-muted)" }}
          >
            {trimmedText.length} симв.
          </span>
        )}
      </div>

      <div className="mb-2 flex flex-wrap gap-1.5">
        {TEXT_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            disabled={isBusy}
            onClick={() => handleInsertTemplate(tpl.snippet)}
            className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-45"
          >
            {tpl.label}
          </button>
        ))}
      </div>

      <textarea
        ref={textAreaRef}
        id="event-import-text"
        name="raw_text"
        aria-label="Текстовый конспект, программа или прайс"
        rows={rows}
        value={rawText}
        disabled={isBusy}
        onChange={(e) => {
          setRawText(e.target.value);
          setFormError(null);
        }}
        placeholder="Вставьте переписку с организатором, прайс-лист (посетитель/спикер/стенд), условия участия и программу..."
        className="ex-input w-full p-2.5 text-xs leading-relaxed scrollbar-thin"
      />
    </div>
  );

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      preventClose={isBusy}
      title={
        initialEventTitle
          ? "Обогащение карточки площадки"
          : "Импорт площадки из PDF, URL или текста"
      }
      subtitle={
        initialEventTitle
          ? "Дополните карточку площадки свежей брошюрой, ссылкой или тарифами"
          : "Загрузите брошюру, ссылку или текст — карточка и тарифы заполнятся автоматически"
      }
      icon={<Upload className="h-4 w-4" strokeWidth={1.85} />}
      maxWidthClassName={activeTab === "manual" ? "max-w-3xl" : "max-w-2xl"}
    >
      <div className="space-y-4">
        {initialEventTitle && (
          <div
            className="flex items-center justify-between gap-3 rounded-[8px] border-l-2 px-3.5 py-2.5 text-xs"
            style={{
              borderLeftColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            <span
              className="shrink-0 font-medium"
              style={{ color: "var(--accent)" }}
            >
              Целевая площадка
            </span>
            <span
              className="truncate font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              {initialEventTitle}
            </span>
          </div>
        )}

        {/* Переключатель 5 вкладок на треке Уровня 2 (--bg-well) */}
        <div
          role="tablist"
          aria-label="Способы добавления площадки"
          className={cn(
            "grid grid-cols-2 gap-1 rounded-[8px] p-1",
            allowManualTab ? "sm:grid-cols-5" : "sm:grid-cols-4"
          )}
          style={{ backgroundColor: "var(--bg-well)" }}
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                disabled={isBusy}
                onClick={() => {
                  setActiveTab(tab.id);
                  setFormError(null);
                }}
                className="ex-focus-ring flex items-center justify-center gap-1.5 rounded-[6px] px-2 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: isActive
                    ? "var(--bg-surface)"
                    : "transparent",
                  color: isActive
                    ? "var(--ink-primary)"
                    : "var(--ink-muted)",
                  boxShadow: isActive ? "var(--shadow-control)" : "none",
                }}
              >
                {tab.icon}
                <span className="truncate">{tab.label}</span>
                {tab.isFilled &&
                  (tab.badgeText ? (
                    <span
                      className="text-xs font-semibold tabular-nums"
                      style={{ color: "var(--dot-success)" }}
                    >
                      {tab.badgeText}
                    </span>
                  ) : (
                    <StatusDot tone="success" size="sm" />
                  ))}
              </button>
            );
          })}
        </div>

        {activeTab === "manual" && allowManualTab ? (
          <div
            className="rounded-[8px] border p-4"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <EventFieldsEditorForm
              mode="create"
              isSubmitting={createManualMutation.isPending}
              onSubmit={handleManualCreate}
              onCancel={onClose}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Скрытый input для PDF, доступный из всех вкладок */}
            <input
              ref={fileInputRef}
              id="event-import-file"
              name="file"
              type="file"
              accept=".pdf,application/pdf"
              aria-label="Загрузить PDF-брошюру"
              disabled={isBusy}
              onChange={(e) => {
                acceptFile(e.target.files?.[0]);
                e.target.value = "";
              }}
              className="hidden"
            />

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[8px] border px-3.5 py-2.5 text-xs"
                style={{
                  borderColor: "var(--dot-danger)",
                  backgroundColor: "var(--bg-hover)",
                  color: "var(--dot-danger)",
                }}
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{formError}</span>
              </div>
            )}

            {/* Блок ввода активной вкладки */}
            <div
              className="rounded-[8px] border p-4"
              style={{
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-hover)",
              }}
            >
              {activeTab === "pdf" && renderPdfField(false)}
              {activeTab === "url" && renderUrlField()}
              {activeTab === "text" && renderTextField(6)}
              {activeTab === "all" && (
                <div className="space-y-4">
                  {renderPdfField(true)}
                  <div
                    className="border-t pt-4"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    {renderUrlField()}
                  </div>
                  <div
                    className="border-t pt-4"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    {renderTextField(4)}
                  </div>
                </div>
              )}
            </div>

            {/* Компактная строка статуса собранных источников */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border px-3.5 py-2.5"
              style={{
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              <span
                className="text-xs font-medium tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                Источники · {filledSourcesCount}/3
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  data-active={hasPdf || activeTab === "pdf"}
                  onClick={() => setActiveTab("pdf")}
                  className="ex-chip-toggle ex-focus-ring inline-flex max-w-[220px] items-center gap-1.5 px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                  title={
                    selectedFile
                      ? `${selectedFile.name} · ${formatFileSize(selectedFile.size)}`
                      : "Перейти к загрузке PDF"
                  }
                >
                  <StatusDot tone={hasPdf ? "success" : "neutral"} size="sm" />
                  <span className="truncate tabular-nums">
                    {selectedFile
                      ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                      : "PDF-файл"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  data-active={hasUrl || activeTab === "url"}
                  onClick={() => setActiveTab("url")}
                  className="ex-chip-toggle ex-focus-ring inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                  title={hasUrl ? trimmedUrl : "Перейти к вводу URL"}
                >
                  <StatusDot
                    tone={
                      isUrlValid ? "success" : hasUrl ? "warning" : "neutral"
                    }
                    size="sm"
                  />
                  <span>URL</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  data-active={hasText || activeTab === "text"}
                  onClick={() => setActiveTab("text")}
                  className="ex-chip-toggle ex-focus-ring inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                  title="Перейти к текстовому конспекту"
                >
                  <StatusDot tone={hasText ? "success" : "neutral"} size="sm" />
                  <span className="tabular-nums">
                    {hasText ? `Текст (${trimmedText.length})` : "Текст"}
                  </span>
                </button>
              </div>
            </div>

            {/* Прогресс распознавания ИИ или карточка результата */}
            {uploadMutation.isPending ? (
              <div
                className="rounded-[8px] border p-3.5 space-y-3"
                style={{
                  borderColor: "var(--border-control)",
                  backgroundColor: "var(--bg-hover)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="flex items-center gap-2 text-xs font-semibold"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      style={{ color: "var(--accent)" }}
                    />
                    <span>Обработка материалов и заполнение карточки…</span>
                  </span>
                  <span
                    className="font-mono text-xs tabular-nums"
                    style={{ color: "var(--accent)" }}
                  >
                    {formatElapsed(elapsedSeconds)}
                  </span>
                </div>

                <AiProgressBar progressPercent={null} active size="thin" />

                <ol className="space-y-1.5 text-xs">
                  {PIPELINE_STEPS.map((step) => {
                    const isDone = activePipelineStep > step.id;
                    const isCurrent = activePipelineStep === step.id;
                    return (
                      <li
                        key={step.id}
                        className="flex items-center gap-2 transition-colors duration-150"
                        style={{
                          color: isDone
                            ? "var(--dot-success)"
                            : isCurrent
                              ? "var(--ink-primary)"
                              : "var(--ink-muted)",
                          fontWeight: isCurrent ? 500 : 400,
                        }}
                      >
                        <span
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums"
                          style={{
                            borderColor: isDone
                              ? "var(--dot-success)"
                              : isCurrent
                                ? "var(--accent)"
                                : "var(--border-control)",
                            color: isDone
                              ? "var(--dot-success)"
                              : isCurrent
                                ? "var(--accent)"
                                : "var(--ink-muted)",
                          }}
                        >
                          {isDone ? (
                            <Check className="h-2.5 w-2.5 stroke-[2.5]" />
                          ) : (
                            step.id
                          )}
                        </span>
                        <span>{step.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ) : uploadResult ? (
              <div
                className="rounded-[8px] border border-l-2 p-4 text-xs space-y-3"
                style={{
                  borderColor: "var(--border-hairline)",
                  borderLeftColor: "var(--dot-success)",
                  backgroundColor: "var(--bg-hover)",
                }}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: "var(--dot-success)" }}
                      strokeWidth={1.85}
                    />
                    <span
                      className="font-semibold leading-snug"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {uploadResult.canonical_title}
                    </span>
                  </div>

                  <span
                    className="inline-flex items-center gap-1.5 shrink-0 font-medium"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    <StatusDot
                      tone={
                        uploadResult.data_status === "ready"
                          ? "success"
                          : "warning"
                      }
                      size="md"
                    />
                    <span>
                      {uploadResult.data_status === "ready"
                        ? "Готово к КП"
                        : "Нужны данные"}
                    </span>
                  </span>
                </div>

                <p
                  className="leading-relaxed"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {uploadResult.message}
                </p>

                <div
                  className="flex items-center justify-between rounded-[6px] border px-3 py-2"
                  style={{
                    borderColor: "var(--border-hairline)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <span style={{ color: "var(--ink-muted)" }}>
                    Извлечено тарифов:
                  </span>
                  <strong
                    className="font-semibold tabular-nums"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {uploadResult.tariffs_count}{" "}
                    {pluralizeRu(uploadResult.tariffs_count, [
                      "тариф",
                      "тарифа",
                      "тарифов",
                    ])}
                  </strong>
                </div>

                {onOpenEventDetails && (
                  <button
                    type="button"
                    onClick={() => {
                      const eventId = uploadResult.event_id;
                      onClose();
                      onOpenEventDetails(eventId);
                    }}
                    className="ex-action-soft ex-focus-ring flex w-full h-9 items-center justify-center gap-1.5 text-xs font-medium cursor-pointer"
                  >
                    <span>Открыть и проверить поля / цены</span>
                    <ArrowRight
                      className="ex-arrow h-3.5 w-3.5"
                      strokeWidth={1.85}
                    />
                  </button>
                )}
              </div>
            ) : null}

            {/* Кнопки действия */}
            <div
              className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:items-center sm:justify-end"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="ex-control ex-focus-ring inline-flex h-9 items-center justify-center px-4 text-xs font-medium cursor-pointer disabled:opacity-45"
                style={{ color: "var(--ink-primary)" }}
              >
                {uploadResult ? "Закрыть" : "Отмена"}
              </button>
              <button
                type="submit"
                disabled={isBusy || filledSourcesCount === 0}
                className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center justify-center gap-1.5 px-4 text-xs font-medium cursor-pointer"
              >
                {uploadMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Распознаём...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Распознать и сохранить</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalDialog>
  );
}
