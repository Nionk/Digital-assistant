import * as React from "react";
import {
  AlertCircle,
  ChevronDown,
  ExternalLink,
  Loader2,
  Pencil,
  Play,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/api/client";
import {
  useCreateScraperSourceMutation,
  useDeleteScraperSourceMutation,
  usePreviewScraperSourceMutation,
  useUpdateScraperSourceMutation,
} from "@/api/queries";
import type {
  ScraperAdapterType,
  ScraperSourceOut,
  ScraperSourcePreviewOut,
} from "@/api/types";
import { CustomSelect } from "@/components/ui/custom-select";
import { StatusDot } from "@/components/ui/status-dot";
import { cn } from "@/lib/utils";
import {
  ADAPTER_LABELS,
  ADAPTER_OPTIONS,
  parseMultilineValues,
} from "./scraperFormatters";

interface ScraperSourcesTabProps {
  sources: ScraperSourceOut[];
  isLoading: boolean;
  onQuickRunSource: (sourceKey: string) => void;
}

interface SourceFormState {
  mode: "create" | "edit";
  editingKey: string | null;
  displayName: string;
  catalogUrlsText: string;
  adapterType: ScraperAdapterType;
  b2bFilterEnabled: boolean;
  russiaOnlineOnly: boolean;
  sourceKey: string;
  cardPatternsText: string;
  excludePatternsText: string;
  useJinaReader: boolean;
  encoding: string;
  maxUrlsPerRun: string;
  isEnabled: boolean;
}

function createInitialFormState(source?: ScraperSourceOut): SourceFormState {
  if (!source) {
    return {
      mode: "create",
      editingKey: null,
      displayName: "",
      catalogUrlsText: "",
      adapterType: "html_list",
      b2bFilterEnabled: false,
      russiaOnlineOnly: true,
      sourceKey: "",
      cardPatternsText: "",
      excludePatternsText: "",
      useJinaReader: false,
      encoding: "utf-8",
      maxUrlsPerRun: "10",
      isEnabled: true,
    };
  }
  return {
    mode: "edit",
    editingKey: source.source_key,
    displayName: source.display_name,
    catalogUrlsText: source.catalog_urls.join("\n"),
    adapterType: source.adapter_type,
    b2bFilterEnabled: source.b2b_filter_enabled,
    russiaOnlineOnly: source.russia_online_only,
    sourceKey: source.source_key,
    cardPatternsText: source.card_url_patterns.join("\n"),
    excludePatternsText: source.exclude_url_patterns.join("\n"),
    useJinaReader: source.use_jina_reader,
    encoding: source.encoding || "utf-8",
    maxUrlsPerRun: String(source.max_urls_per_run ?? 10),
    isEnabled: source.is_enabled,
  };
}

export function ScraperSourcesTab({
  sources,
  isLoading,
  onQuickRunSource,
}: ScraperSourcesTabProps) {
  const createMutation = useCreateScraperSourceMutation();
  const updateMutation = useUpdateScraperSourceMutation();
  const deleteMutation = useDeleteScraperSourceMutation();
  const previewMutation = usePreviewScraperSourceMutation();

  const [formState, setFormState] = React.useState<SourceFormState | null>(
    null
  );
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [previewResult, setPreviewResult] =
    React.useState<ScraperSourcePreviewOut | null>(null);
  const [togglingKey, setTogglingKey] = React.useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = React.useState<string | null>(
    null
  );

  const isFormSubmitting =
    createMutation.isPending || updateMutation.isPending;

  const openCreateForm = () => {
    setFormState(createInitialFormState());
    setShowAdvanced(false);
    setFormError(null);
    setPreviewResult(null);
  };

  const openEditForm = (source: ScraperSourceOut) => {
    const nextState = createInitialFormState(source);
    setFormState(nextState);
    const hasCustomAdvanced =
      source.card_url_patterns.length > 0 ||
      source.exclude_url_patterns.length > 0 ||
      source.use_jina_reader ||
      source.encoding !== "utf-8" ||
      source.max_urls_per_run !== 10;
    setShowAdvanced(hasCustomAdvanced);
    setFormError(null);
    setPreviewResult(null);
  };

  const closeForm = () => {
    if (isFormSubmitting || previewMutation.isPending) return;
    setFormState(null);
    setFormError(null);
    setPreviewResult(null);
  };

  const handleToggleEnabled = async (source: ScraperSourceOut) => {
    setTogglingKey(source.source_key);
    try {
      const updated = await updateMutation.mutateAsync({
        sourceKey: source.source_key,
        payload: { is_enabled: !source.is_enabled },
      });
      toast.success(
        updated.is_enabled
          ? `Площадка «${updated.display_name}» включена.`
          : `Площадка «${updated.display_name}» отключена.`
      );
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : "Не удалось обновить статус площадки.";
      toast.error(msg);
    } finally {
      setTogglingKey(null);
    }
  };

  const handleConfirmDelete = async (source: ScraperSourceOut) => {
    try {
      await deleteMutation.mutateAsync(source.source_key);
      toast.success(`Площадка «${source.display_name}» удалена.`);
      setConfirmDeleteKey(null);
      if (formState?.editingKey === source.source_key) {
        setFormState(null);
      }
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Не удалось удалить площадку.";
      toast.error(msg);
    }
  };

  const handlePreview = async () => {
    if (!formState) return;
    setFormError(null);
    setPreviewResult(null);

    const catalogUrls = parseMultilineValues(formState.catalogUrlsText);
    if (catalogUrls.length === 0) {
      const msg = "Укажите хотя бы один URL каталога или RSS для проверки.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    try {
      const res = await previewMutation.mutateAsync({
        catalog_urls: catalogUrls,
        adapter_type: formState.adapterType,
        card_url_patterns: parseMultilineValues(formState.cardPatternsText),
        exclude_url_patterns: parseMultilineValues(
          formState.excludePatternsText
        ),
        b2b_filter_enabled: formState.b2bFilterEnabled,
        russia_online_only: formState.russiaOnlineOnly,
        use_jina_reader: formState.useJinaReader,
        encoding: formState.encoding.trim() || "utf-8",
      });
      setPreviewResult(res);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Не удалось выполнить предпросмотр ссылок.";
      setFormError(msg);
      toast.error(msg);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;
    setFormError(null);

    const displayName = formState.displayName.trim();
    if (displayName.length < 2) {
      setFormError("Название площадки должно содержать минимум 2 символа.");
      return;
    }

    const catalogUrls = parseMultilineValues(formState.catalogUrlsText);
    if (catalogUrls.length === 0) {
      setFormError("Укажите хотя бы один URL каталога или RSS.");
      return;
    }

    const maxUrlsNum = Number(formState.maxUrlsPerRun.trim() || "10");
    if (
      !Number.isInteger(maxUrlsNum) ||
      maxUrlsNum < 1 ||
      maxUrlsNum > 50
    ) {
      setFormError(
        "Лимит новых URL за запуск должен быть целым числом от 1 до 50."
      );
      return;
    }

    const cardPatterns = parseMultilineValues(formState.cardPatternsText);
    const excludePatterns = parseMultilineValues(formState.excludePatternsText);
    const encodingVal = formState.encoding.trim() || "utf-8";

    try {
      if (formState.mode === "create") {
        const created = await createMutation.mutateAsync({
          display_name: displayName,
          catalog_urls: catalogUrls,
          adapter_type: formState.adapterType,
          b2b_filter_enabled: formState.b2bFilterEnabled,
          russia_online_only: formState.russiaOnlineOnly,
          source_key: formState.sourceKey.trim() || null,
          card_url_patterns: cardPatterns,
          exclude_url_patterns: excludePatterns,
          use_jina_reader: formState.useJinaReader,
          encoding: encodingVal,
          max_urls_per_run: maxUrlsNum,
          is_enabled:
            formState.adapterType === "manual_only"
              ? false
              : formState.isEnabled,
        });
        toast.success(`Площадка «${created.display_name}» добавлена.`);
        setFormState(null);
        setPreviewResult(null);
      } else if (formState.editingKey) {
        const isArchdialog = formState.editingKey === "archdialog";
        const updated = await updateMutation.mutateAsync({
          sourceKey: formState.editingKey,
          payload: {
            display_name: displayName,
            catalog_urls: catalogUrls,
            ...(isArchdialog ? {} : { adapter_type: formState.adapterType }),
            b2b_filter_enabled: formState.b2bFilterEnabled,
            russia_online_only: formState.russiaOnlineOnly,
            card_url_patterns: cardPatterns,
            exclude_url_patterns: excludePatterns,
            use_jina_reader: formState.useJinaReader,
            encoding: encodingVal,
            max_urls_per_run: maxUrlsNum,
            is_enabled:
              formState.adapterType === "manual_only"
                ? false
                : formState.isEnabled,
          },
        });
        toast.success(
          `Настройки площадки «${updated.display_name}» сохранены.`
        );
        setFormState(null);
        setPreviewResult(null);
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : "Не удалось сохранить настройки площадки.";
      setFormError(msg);
      toast.error(msg);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
          Всего площадок в базе:{" "}
          <strong
            className="font-semibold tabular-nums"
            style={{ color: "var(--ink-primary)" }}
          >
            {sources.length}
          </strong>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="ex-btn-cta ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Добавить площадку</span>
        </button>
      </div>

      {/* Форма создания / редактирования */}
      {formState && (
        <form
          onSubmit={handleSaveForm}
          className="rounded-[8px] border p-4 space-y-3.5"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--bg-hover)",
          }}
        >
          <div
            className="flex items-center justify-between border-b pb-2.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <h3
              className="text-sm font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              {formState.mode === "create"
                ? "Новая площадка мониторинга"
                : `Редактирование: ${formState.displayName || formState.editingKey}`}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              disabled={isFormSubmitting || previewMutation.isPending}
              aria-label="Закрыть форму"
              className="ex-control ex-focus-ring flex h-7 w-7 items-center justify-center cursor-pointer disabled:opacity-45"
              style={{ color: "var(--ink-secondary)" }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-3">
            <div>
              <label
                htmlFor="source-form-display-name"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: "var(--ink-secondary)" }}
              >
                Название площадки *
              </label>
              <input
                id="source-form-display-name"
                type="text"
                required
                value={formState.displayName}
                onChange={(e) =>
                  setFormState((prev) =>
                    prev ? { ...prev, displayName: e.target.value } : prev
                  )
                }
                placeholder="Например, СтройФорум Урал"
                className="ex-input h-9 w-full px-3 text-xs"
              />
            </div>

            <div>
              <span
                className="mb-1.5 block text-xs font-medium"
                style={{ color: "var(--ink-secondary)" }}
              >
                Тип адаптера
              </span>
              <CustomSelect<ScraperAdapterType>
                value={formState.adapterType}
                onChange={(val) =>
                  setFormState((prev) =>
                    prev
                      ? {
                          ...prev,
                          adapterType: val,
                          isEnabled:
                            val === "manual_only" ? false : prev.isEnabled,
                        }
                      : prev
                  )
                }
                options={ADAPTER_OPTIONS}
                disabled={
                  isFormSubmitting || formState.editingKey === "archdialog"
                }
                ariaLabel="Тип адаптера площадки"
                className="w-full"
                buttonClassName="w-full h-9 px-3 text-xs"
                menuClassName="w-full"
              />
              {formState.editingKey === "archdialog" && (
                <p
                  className="mt-1 text-xs"
                  style={{ color: "var(--dot-warning)" }}
                >
                  Для АрхДиалог (Timepad) тип адаптера заблокирован.
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="source-form-catalog-urls"
              className="mb-1.5 block text-xs font-medium"
              style={{ color: "var(--ink-secondary)" }}
            >
              URL каталога или RSS (по одному в строке) *
            </label>
            <textarea
              id="source-form-catalog-urls"
              rows={2}
              required
              value={formState.catalogUrlsText}
              onChange={(e) =>
                setFormState((prev) =>
                  prev ? { ...prev, catalogUrlsText: e.target.value } : prev
                )
              }
              placeholder="https://example.ru/events/"
              className="ex-input w-full px-3 py-2 font-mono text-xs scrollbar-thin"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-active={formState.b2bFilterEnabled}
              onClick={() =>
                setFormState((prev) =>
                  prev
                    ? { ...prev, b2bFilterEnabled: !prev.b2bFilterEnabled }
                    : prev
                )
              }
              className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              Фильтр B2C
            </button>

            <button
              type="button"
              data-active={formState.russiaOnlineOnly}
              onClick={() =>
                setFormState((prev) =>
                  prev
                    ? { ...prev, russiaOnlineOnly: !prev.russiaOnlineOnly }
                    : prev
                )
              }
              className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              Только РФ и онлайн
            </button>

            {formState.adapterType !== "manual_only" && (
              <button
                type="button"
                data-active={formState.isEnabled}
                onClick={() =>
                  setFormState((prev) =>
                    prev ? { ...prev, isEnabled: !prev.isEnabled } : prev
                  )
                }
                className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer"
              >
                Активна в мониторинге
              </button>
            )}
          </div>

          {/* Сворачиваемые расширенные настройки на чистом CSS .ex-acc */}
          <div
            className="rounded-[8px] border overflow-hidden"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <button
              type="button"
              onClick={() => setShowAdvanced((prev) => !prev)}
              aria-expanded={showAdvanced}
              className="ex-focus-ring flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              <span>Расширенные настройки (фильтры URL, обход, лимиты)</span>
              <ChevronDown
                className={cn(
                  "h-4 w-4 transition-transform duration-200",
                  showAdvanced && "rotate-180"
                )}
              />
            </button>

            <div className="ex-acc" data-open={showAdvanced}>
              <div className="ex-acc-inner">
                <div
                  className="border-t p-3.5 space-y-3"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="source-form-key"
                        className="mb-1 block text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Ключ источника
                      </label>
                      <input
                        id="source-form-key"
                        type="text"
                        value={formState.sourceKey}
                        disabled={formState.mode === "edit"}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev ? { ...prev, sourceKey: e.target.value } : prev
                          )
                        }
                        placeholder="Авто из названия"
                        className="ex-input h-8 w-full px-2.5 font-mono text-xs disabled:opacity-50"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="source-form-encoding"
                        className="mb-1 block text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Кодировка страницы
                      </label>
                      <input
                        id="source-form-encoding"
                        type="text"
                        value={formState.encoding}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev ? { ...prev, encoding: e.target.value } : prev
                          )
                        }
                        placeholder="utf-8"
                        className="ex-input h-8 w-full px-2.5 font-mono text-xs"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="source-form-max-urls"
                        className="mb-1 block text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Макс. новых URL (1–50)
                      </label>
                      <input
                        id="source-form-max-urls"
                        type="number"
                        min={1}
                        max={50}
                        value={formState.maxUrlsPerRun}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev
                              ? { ...prev, maxUrlsPerRun: e.target.value }
                              : prev
                          )
                        }
                        className="ex-input h-8 w-full px-2.5 text-xs tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="source-form-card-patterns"
                        className="mb-1 block text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Regex-паттерны карточек (1 на строку)
                      </label>
                      <textarea
                        id="source-form-card-patterns"
                        rows={2}
                        value={formState.cardPatternsText}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev
                              ? { ...prev, cardPatternsText: e.target.value }
                              : prev
                          )
                        }
                        placeholder="/events/\d+"
                        className="ex-input w-full px-2.5 py-1.5 font-mono text-xs scrollbar-thin"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="source-form-exclude-patterns"
                        className="mb-1 block text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Regex-исключения (1 на строку)
                      </label>
                      <textarea
                        id="source-form-exclude-patterns"
                        rows={2}
                        value={formState.excludePatternsText}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev
                              ? { ...prev, excludePatternsText: e.target.value }
                              : prev
                          )
                        }
                        placeholder="/archive/"
                        className="ex-input w-full px-2.5 py-1.5 font-mono text-xs scrollbar-thin"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    data-active={formState.useJinaReader}
                    onClick={() =>
                      setFormState((prev) =>
                        prev
                          ? { ...prev, useJinaReader: !prev.useJinaReader }
                          : prev
                      )
                    }
                    className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    Обход через внешний парсер страниц
                  </button>
                </div>
              </div>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[8px] border border-l-2 p-2.5 text-xs"
              style={{
                borderColor: "var(--border-hairline)",
                borderLeftColor: "var(--dot-danger)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--dot-danger)",
              }}
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Результат Preview */}
          {previewResult && (
            <div
              className="rounded-[8px] border p-3.5 space-y-2.5"
              style={{
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              {previewResult.total_catalog_urls > 1 && (
                <div
                  className="rounded-[6px] px-2.5 py-1.5 text-xs"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  Проверен 1-й URL из {previewResult.total_catalog_urls}:{" "}
                  <span className="font-mono break-all">
                    {previewResult.checked_url}
                  </span>
                </div>
              )}

              {previewResult.error ? (
                <div
                  className="flex items-start gap-2 text-xs"
                  style={{ color: "var(--dot-danger)" }}
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{previewResult.error}</span>
                </div>
              ) : (
                <>
                  <div
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <StatusDot tone="success" size="sm" />
                      <span>Найдено: {previewResult.discovered_count}</span>
                    </span>
                    <span style={{ color: "var(--ink-muted)" }}>
                      · Отсеяно B2C: {previewResult.rejected_b2c}
                    </span>
                    <span style={{ color: "var(--ink-muted)" }}>
                      · Не РФ/онлайн: {previewResult.rejected_geo}
                    </span>
                  </div>

                  {previewResult.sample_candidates.length === 0 ? (
                    <p
                      className="text-xs"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Подходящих ссылок на первой странице не обнаружено.
                      Проверьте URL каталога или regex-фильтры.
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-48 overflow-y-auto pr-1 scrollbar-thin">
                      {previewResult.sample_candidates.map((cand, idx) => (
                        <li
                          key={`${cand.url}-${idx}`}
                          className="rounded-[6px] border px-3 py-2 text-xs"
                          style={{
                            borderColor: "var(--border-hairline)",
                            backgroundColor: "var(--bg-hover)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <a
                              href={cand.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium hover:underline truncate"
                              style={{ color: "var(--accent)" }}
                            >
                              <span className="truncate">
                                {cand.title || cand.url}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                            {cand.is_digest && (
                              <span
                                className="shrink-0 text-xs font-medium"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                Дайджест
                              </span>
                            )}
                          </div>
                          <div
                            className="font-mono text-xs truncate"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            {cand.url}
                          </div>
                          {cand.snippet && (
                            <p
                              className="mt-0.5 text-xs line-clamp-2"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              {cand.snippet}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}

          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <button
              type="button"
              disabled={previewMutation.isPending || isFormSubmitting}
              onClick={handlePreview}
              className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer disabled:opacity-45"
              style={{ color: "var(--ink-primary)" }}
            >
              {previewMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Проверка...</span>
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Проверить ссылки</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeForm}
                disabled={isFormSubmitting}
                className="ex-control ex-focus-ring inline-flex h-8 items-center px-3 text-xs font-medium cursor-pointer disabled:opacity-45"
                style={{ color: "var(--ink-primary)" }}
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={isFormSubmitting}
                className="ex-btn-cta ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3.5 text-xs font-medium cursor-pointer"
              >
                {isFormSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Сохранение...</span>
                  </>
                ) : formState.mode === "create" ? (
                  "Создать площадку"
                ) : (
                  "Сохранить изменения"
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Список всех площадок */}
      {isLoading ? (
        <div
          className="flex items-center justify-center gap-2 py-8 text-xs"
          style={{ color: "var(--ink-muted)" }}
        >
          <Loader2
            className="h-4 w-4 animate-spin"
            style={{ color: "var(--accent)" }}
          />
          <span>Загрузка площадок...</span>
        </div>
      ) : sources.length === 0 ? (
        <div
          className="rounded-[8px] border p-6 text-center text-xs"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-hover)",
            color: "var(--ink-muted)",
          }}
        >
          Список площадок пуст. Добавьте первую площадку мониторинга.
        </div>
      ) : (
        <div className="space-y-2.5">
          {sources.map((src) => {
            const isManual = src.adapter_type === "manual_only";
            const extraUrlsCount = Math.max(0, src.catalog_urls.length - 1);
            const isConfirmingDelete = confirmDeleteKey === src.source_key;

            const featureParts = [
              src.is_builtin ? "Встроенная" : "Пользовательская",
              ADAPTER_LABELS[src.adapter_type],
              src.b2b_filter_enabled ? "B2C-фильтр" : null,
              src.russia_online_only ? "РФ/онлайн" : null,
              src.use_jina_reader ? "Внешний парсер" : null,
              `лимит: ${src.max_urls_per_run} URL`,
            ].filter(Boolean);

            return (
              <div
                key={src.source_key}
                className={cn(
                  "rounded-[8px] border p-3.5 transition-opacity duration-150",
                  !src.is_enabled && !isManual && "opacity-70"
                )}
                style={{
                  borderColor: "var(--border-hairline)",
                  backgroundColor: "var(--bg-surface)",
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <StatusDot
                        tone={
                          isManual
                            ? "neutral"
                            : src.is_enabled
                              ? "success"
                              : "danger"
                        }
                        size="md"
                      />
                      <span
                        className="text-sm font-semibold"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {src.display_name}
                      </span>
                      {!isManual && !src.is_enabled && (
                        <span
                          className="text-xs font-medium"
                          style={{ color: "var(--dot-danger)" }}
                        >
                          · Отключена
                        </span>
                      )}
                    </div>

                    <p
                      className="text-xs tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {featureParts.join(" · ")}
                    </p>

                    {src.catalog_urls[0] && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <a
                          href={src.catalog_urls[0]}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs hover:underline truncate max-w-[420px]"
                          style={{ color: "var(--accent)" }}
                        >
                          <span className="truncate">
                            {src.catalog_urls[0]}
                          </span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                        {extraUrlsCount > 0 && (
                          <span
                            title={src.catalog_urls.slice(1).join("\n")}
                            className="text-xs font-medium tabular-nums cursor-help"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            +{extraUrlsCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Действия по площадке */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!isManual && (
                      <>
                        <button
                          type="button"
                          disabled={togglingKey === src.source_key}
                          data-active={src.is_enabled}
                          onClick={() => handleToggleEnabled(src)}
                          className="ex-chip-toggle ex-focus-ring inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45"
                        >
                          {togglingKey === src.source_key ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Power className="h-3 w-3" strokeWidth={1.75} />
                          )}
                          <span>{src.is_enabled ? "Вкл" : "Выкл"}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!src.is_enabled}
                          onClick={() => onQuickRunSource(src.source_key)}
                          title={
                            src.is_enabled
                              ? "Перейти к запуску этой площадки"
                              : "Сначала включите площадку"
                          }
                          className="ex-control ex-focus-ring inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          <Play className="h-3 w-3" strokeWidth={1.75} />
                          <span>Запустить</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditForm(src)}
                      className="ex-control ex-focus-ring inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      <Pencil className="h-3 w-3" strokeWidth={1.75} />
                      <span>Изменить</span>
                    </button>

                    {!src.is_builtin && !isConfirmingDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(src.source_key)}
                        className="ex-btn-ghost ex-focus-ring inline-flex h-7 items-center gap-1 px-2 text-xs font-medium hover:text-[var(--dot-danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                        <span>Удалить</span>
                      </button>
                    )}

                    {!src.is_builtin && isConfirmingDelete && (
                      <div
                        className="inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-1"
                        style={{
                          borderColor: "var(--dot-danger)",
                          backgroundColor: "var(--bg-hover)",
                        }}
                      >
                        <span
                          className="text-xs font-medium"
                          style={{ color: "var(--dot-danger)" }}
                        >
                          Удалить?
                        </span>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => handleConfirmDelete(src)}
                          className="ex-focus-ring rounded-[4px] px-2 py-0.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                          style={{ backgroundColor: "var(--dot-danger)" }}
                        >
                          Да
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => setConfirmDeleteKey(null)}
                          className="ex-control ex-focus-ring px-2 py-0.5 text-xs cursor-pointer"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          Нет
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
