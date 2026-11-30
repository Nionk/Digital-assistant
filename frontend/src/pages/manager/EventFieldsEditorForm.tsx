import * as React from "react";
import {
  Plus,
  Trash2,
  X,
  AlertCircle,
  Loader2,
  Check,
  Globe,
  Link2,
} from "lucide-react";
import type {
  EventCreateManualIn,
  EventDetailOut,
  EventFormat,
  EventTariffWriteIn,
  ParticipationRole,
} from "@/api/types";
import { CustomSelect } from "@/components/ui/custom-select";
import { DateInput } from "@/components/ui/date-input";
import { FORMAT_LABELS, formatRub } from "@/lib/formatters";
import { CATALOG_ROLE_LABELS } from "./catalog/catalogUtils";

const VAT_RATE = 1.2;

const FORMAT_SELECT_OPTIONS: Array<{ value: EventFormat; label: string }> = [
  { value: "forum", label: FORMAT_LABELS.forum },
  { value: "conference", label: FORMAT_LABELS.conference },
  { value: "roundtable", label: FORMAT_LABELS.roundtable },
  { value: "business_breakfast", label: FORMAT_LABELS.business_breakfast },
  { value: "session", label: FORMAT_LABELS.session },
];

const ROLE_SELECT_OPTIONS: Array<{ value: ParticipationRole; label: string }> = [
  { value: "delegate", label: CATALOG_ROLE_LABELS.delegate },
  { value: "speaker", label: CATALOG_ROLE_LABELS.speaker },
  { value: "sponsor", label: CATALOG_ROLE_LABELS.sponsor },
];

type TariffPriceMode = "paid" | "free" | "on_request";

interface TariffDraftRow {
  localKey: string;
  tariff_id: number | null;
  tariff_name: string;
  participation_role: ParticipationRole;
  priceMode: TariffPriceMode;
  priceInput: string;
  is_vat_included: boolean;
  included_benefits: string;
}

export interface EventFieldsEditorFormProps {
  mode: "create" | "edit";
  initialEvent?: EventDetailOut | null;
  isSubmitting: boolean;
  onSubmit: (payload: EventCreateManualIn) => Promise<void> | void;
  onCancel: () => void;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function getDefaultDateIso(offsetDays = 14): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildInitialTariffs(event?: EventDetailOut | null): TariffDraftRow[] {
  if (!event || event.tariffs.length === 0) {
    return [];
  }
  return event.tariffs.map((t, idx) => {
    let priceMode: TariffPriceMode = "on_request";
    let priceInput = "";
    if (t.price === 0) {
      priceMode = "free";
    } else if (t.price !== null) {
      priceMode = "paid";
      priceInput = String(t.price);
    }
    return {
      localKey: `existing-${t.tariff_id}-${idx}`,
      tariff_id: t.tariff_id,
      tariff_name: t.tariff_name,
      participation_role: t.participation_role,
      priceMode,
      priceInput,
      is_vat_included: t.is_vat_included,
      included_benefits: t.included_benefits ?? "",
    };
  });
}

function buildInitialSourceUrls(event?: EventDetailOut | null): string[] {
  if (!event) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  const rawList =
    event.source_urls.length > 0
      ? event.source_urls
      : event.website_url
        ? [event.website_url]
        : [];
  for (const url of rawList) {
    const trimmed = url.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function EventFieldsEditorForm({
  mode,
  initialEvent = null,
  isSubmitting,
  onSubmit,
  onCancel,
}: EventFieldsEditorFormProps) {
  const defaultDate = React.useMemo(() => getDefaultDateIso(14), []);

  const [canonicalTitle, setCanonicalTitle] = React.useState(
    initialEvent?.canonical_title ?? ""
  );
  const [eventFormat, setEventFormat] = React.useState<EventFormat>(
    initialEvent?.event_format ?? "conference"
  );
  const [isOnline, setIsOnline] = React.useState<boolean>(
    initialEvent?.is_online ?? false
  );
  const [city, setCity] = React.useState<string>(initialEvent?.city ?? "");
  const [venue, setVenue] = React.useState<string>(initialEvent?.venue ?? "");
  const [startDate, setStartDate] = React.useState<string>(
    initialEvent?.start_date ?? defaultDate
  );
  const [endDate, setEndDate] = React.useState<string>(
    initialEvent?.end_date ?? defaultDate
  );
  const [summary, setSummary] = React.useState<string>(
    initialEvent?.summary ?? ""
  );
  const [fullRegulation, setFullRegulation] = React.useState<string>(
    initialEvent?.full_regulation_markdown ?? ""
  );
  const [themes, setThemes] = React.useState<string[]>(
    initialEvent?.themes ?? []
  );
  const [themeInput, setThemeInput] = React.useState("");
  const [sourceUrls, setSourceUrls] = React.useState<string[]>(() =>
    buildInitialSourceUrls(initialEvent)
  );
  const [urlInput, setUrlInput] = React.useState("");
  const [tariffs, setTariffs] = React.useState<TariffDraftRow[]>(() =>
    buildInitialTariffs(initialEvent)
  );
  const [formError, setFormError] = React.useState<string | null>(null);

  const nextTariffSeqRef = React.useRef(1);

  const handleAddTheme = () => {
    const trimmed = themeInput.trim();
    if (!trimmed) return;
    if (!themes.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      setThemes((prev) => [...prev, trimmed]);
    }
    setThemeInput("");
  };

  const handleRemoveTheme = (tag: string) => {
    setThemes((prev) => prev.filter((t) => t !== tag));
  };

  const handleAddSourceUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!isValidHttpUrl(trimmed)) {
      setFormError(
        `Некорректный URL «${trimmed}»: требуется протокол http:// или https://.`
      );
      return;
    }
    if (!sourceUrls.includes(trimmed)) {
      setSourceUrls((prev) => [...prev, trimmed]);
    }
    setUrlInput("");
    setFormError(null);
  };

  const handleRemoveSourceUrl = (url: string) => {
    setSourceUrls((prev) => prev.filter((u) => u !== url));
  };

  const handleAddTariff = () => {
    const seq = nextTariffSeqRef.current++;
    setTariffs((prev) => [
      ...prev,
      {
        localKey: `new-${seq}`,
        tariff_id: null,
        tariff_name: "",
        participation_role: "delegate",
        priceMode: "paid",
        priceInput: "",
        is_vat_included: true,
        included_benefits: "",
      },
    ]);
  };

  const handleUpdateTariff = (
    localKey: string,
    patch: Partial<TariffDraftRow>
  ) => {
    setTariffs((prev) =>
      prev.map((row) =>
        row.localKey === localKey ? { ...row, ...patch } : row
      )
    );
    setFormError(null);
  };

  const handleRemoveTariff = (localKey: string) => {
    setTariffs((prev) => prev.filter((row) => row.localKey !== localKey));
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = canonicalTitle.trim();
    if (trimmedTitle.length < 2) {
      setFormError("Укажите официальное название мероприятия (минимум 2 символа).");
      return;
    }

    const trimmedCity = city.trim();
    if (!isOnline && !trimmedCity) {
      setFormError(
        "Укажите город проведения или отметьте, что мероприятие проходит в онлайн-формате."
      );
      return;
    }

    if (!startDate || !endDate) {
      setFormError("Укажите даты начала и окончания мероприятия.");
      return;
    }

    if (endDate < startDate) {
      setFormError("Дата окончания мероприятия не может быть раньше даты начала.");
      return;
    }

    const trimmedSummary = summary.trim();
    if (!trimmedSummary) {
      setFormError("Заполните краткое описание и целевую аудиторию мероприятия.");
      return;
    }

    const pendingUrl = urlInput.trim();
    const finalSourceUrls = [...sourceUrls];
    if (pendingUrl) {
      if (!isValidHttpUrl(pendingUrl)) {
        setFormError(
          `Некорректный URL источника «${pendingUrl}»: ожидается http:// или https://.`
        );
        return;
      }
      if (!finalSourceUrls.includes(pendingUrl)) {
        finalSourceUrls.push(pendingUrl);
      }
    }

    for (const url of finalSourceUrls) {
      if (!isValidHttpUrl(url)) {
        setFormError(
          `Некорректный URL источника «${url}»: ожидается http:// или https://.`
        );
        return;
      }
    }

    const pendingTheme = themeInput.trim();
    const finalThemes = [...themes];
    if (
      pendingTheme &&
      !finalThemes.some((t) => t.toLowerCase() === pendingTheme.toLowerCase())
    ) {
      finalThemes.push(pendingTheme);
    }

    const compiledTariffs: EventTariffWriteIn[] = [];
    for (let i = 0; i < tariffs.length; i++) {
      const row = tariffs[i];
      const name = row.tariff_name.trim();
      if (!name) {
        setFormError(`Укажите название для тарифа #${i + 1}.`);
        return;
      }

      let priceValue: number | null = null;
      let vatIncluded = true;

      if (row.priceMode === "free") {
        priceValue = 0;
        vatIncluded = true;
      } else if (row.priceMode === "on_request") {
        priceValue = null;
        vatIncluded = true;
      } else {
        const normalized = row.priceInput.replace(/\s+/g, "").replace(",", ".");
        const parsed = Number(normalized);
        if (
          normalized === "" ||
          !Number.isFinite(parsed) ||
          parsed < 0 ||
          parsed >= 10_000_000_000
        ) {
          setFormError(
            `Укажите корректную стоимость в рублях для тарифа «${name}».`
          );
          return;
        }
        priceValue = parsed;
        vatIncluded = row.is_vat_included;
      }

      compiledTariffs.push({
        tariff_id: row.tariff_id,
        tariff_name: name,
        participation_role: row.participation_role,
        price: priceValue,
        is_vat_included: vatIncluded,
        included_benefits: row.included_benefits.trim() || null,
      });
    }

    const payload: EventCreateManualIn = {
      canonical_title: trimmedTitle,
      event_format: eventFormat,
      city: trimmedCity || null,
      is_online: isOnline,
      venue: venue.trim() || null,
      start_date: startDate,
      end_date: endDate,
      summary: trimmedSummary,
      full_regulation_markdown: fullRegulation.trim() || null,
      themes: finalThemes,
      source_urls: finalSourceUrls,
      tariffs: compiledTariffs,
    };

    try {
      await onSubmit(payload);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Не удалось сохранить карточку мероприятия."
      );
    }
  };

  const summaryLength = summary.trim().length;
  const regulationLength = fullRegulation.trim().length;

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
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
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{formError}</span>
        </div>
      )}

      {/* Название и формат */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <label
            htmlFor="event-editor-title"
            className="mb-1.5 block text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Название мероприятия *
          </label>
          <input
            id="event-editor-title"
            name="canonical_title"
            type="text"
            required
            disabled={isSubmitting}
            value={canonicalTitle}
            onChange={(e) => {
              setCanonicalTitle(e.target.value);
              setFormError(null);
            }}
            placeholder="Например: Форум 100+ TechnoBuild 2026"
            className="ex-input h-9 w-full px-3 text-xs"
          />
        </div>

        <div className="sm:col-span-4">
          <span
            className="mb-1.5 block text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Формат *
          </span>
          <CustomSelect
            value={eventFormat}
            onChange={(val) => setEventFormat(val)}
            options={FORMAT_SELECT_OPTIONS}
            disabled={isSubmitting}
            ariaLabel="Формат мероприятия"
            className="w-full"
            buttonClassName="w-full h-9 text-xs"
          />
        </div>
      </div>

      {/* Даты проведения */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="event-editor-start-date"
            className="mb-1.5 block text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Дата начала *
          </label>
          <DateInput
            id="event-editor-start-date"
            name="start_date"
            value={startDate}
            onChange={(val) => {
              setStartDate(val);
              if (!endDate || (val && endDate < val)) {
                setEndDate(val);
              }
              setFormError(null);
            }}
            ariaLabel="Дата начала мероприятия"
            inputClassName="h-9 w-full text-xs"
          />
        </div>

        <div>
          <label
            htmlFor="event-editor-end-date"
            className="mb-1.5 block text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Дата окончания *
          </label>
          <DateInput
            id="event-editor-end-date"
            name="end_date"
            value={endDate}
            onChange={(val) => {
              setEndDate(val);
              setFormError(null);
            }}
            ariaLabel="Дата окончания мероприятия"
            ariaInvalid={Boolean(startDate && endDate && endDate < startDate)}
            inputClassName="h-9 w-full text-xs"
          />
        </div>
      </div>

      {/* Локация: Онлайн / Город / Площадка */}
      <div
        className="rounded-[8px] border p-3.5 space-y-3"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-hover)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="text-xs font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Локация проведения
          </span>

          <button
            type="button"
            disabled={isSubmitting}
            aria-pressed={isOnline}
            data-active={isOnline}
            onClick={() => {
              setIsOnline((prev) => !prev);
              setFormError(null);
            }}
            className="ex-chip-toggle ex-focus-ring inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Онлайн-мероприятие</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="event-editor-city"
              className="mb-1 block text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              Город {!isOnline ? "*" : "(опционально для гибрида)"}
            </label>
            <input
              id="event-editor-city"
              name="city"
              type="text"
              disabled={isSubmitting}
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setFormError(null);
              }}
              placeholder={isOnline ? "Необязательно для онлайн" : "Москва"}
              className="ex-input h-8 w-full px-2.5 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="event-editor-venue"
              className="mb-1 block text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              Площадка / адрес / платформа
            </label>
            <input
              id="event-editor-venue"
              name="venue"
              type="text"
              disabled={isSubmitting}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder={
                isOnline
                  ? "Zoom / МТС Линк / онлайн-платформа"
                  : "МВЦ «Крокус Экспо»"
              }
              className="ex-input h-8 w-full px-2.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Краткое описание */}
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="event-editor-summary"
            className="block text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Краткое описание и аудитория *
          </label>
          <span
            className="text-xs tabular-nums"
            style={{ color: "var(--ink-muted)" }}
          >
            {summaryLength > 0 ? `${summaryLength} симв.` : ""}
          </span>
        </div>
        <textarea
          id="event-editor-summary"
          name="summary"
          rows={3}
          required
          disabled={isSubmitting}
          value={summary}
          onChange={(e) => {
            setSummary(e.target.value);
            setFormError(null);
          }}
          placeholder="Краткая концепция, ключевые темы, состав аудитории (девелоперы, проектировщики, генподрядчики)..."
          className="ex-input w-full p-2.5 text-xs leading-relaxed scrollbar-thin"
        />
      </div>

      {/* Отраслевые тематики */}
      <div>
        <label
          htmlFor="event-editor-theme-input"
          className="mb-1.5 block text-xs font-medium"
          style={{ color: "var(--ink-secondary)" }}
        >
          Отраслевые тематики
        </label>
        <div className="flex items-center gap-2">
          <input
            id="event-editor-theme-input"
            type="text"
            disabled={isSubmitting}
            value={themeInput}
            onChange={(e) => setThemeInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTheme();
              }
            }}
            placeholder="КРТ, BIM/ТИМ, архитектура, стройматериалы..."
            className="ex-input h-8 flex-1 px-2.5 text-xs"
          />
          <button
            type="button"
            disabled={isSubmitting || !themeInput.trim()}
            onClick={handleAddTheme}
            className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45"
            style={{ color: "var(--ink-primary)" }}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Добавить</span>
          </button>
        </div>

        {themes.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {themes.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-[5px] border px-2 py-0.5 text-xs font-medium"
                style={{
                  borderColor: "var(--border-control)",
                  backgroundColor: "var(--bg-hover)",
                  color: "var(--ink-primary)",
                }}
              >
                <span>{tag}</span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleRemoveTheme(tag)}
                  aria-label={`Удалить тему ${tag}`}
                  className="ex-focus-ring rounded p-0.5 transition-colors hover:text-[var(--dot-danger)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Ссылки на первоисточники */}
      <div>
        <label
          htmlFor="event-editor-url-input"
          className="mb-1.5 block text-xs font-medium"
          style={{ color: "var(--ink-secondary)" }}
        >
          Ссылки на источники (http/https)
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Link2
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: "var(--ink-muted)" }}
              strokeWidth={1.75}
            />
            <input
              id="event-editor-url-input"
              type="url"
              disabled={isSubmitting}
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSourceUrl();
                }
              }}
              placeholder="https://forum-example.ru"
              className="ex-input h-8 w-full pl-8 pr-2.5 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={isSubmitting || !urlInput.trim()}
            onClick={handleAddSourceUrl}
            className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45"
            style={{ color: "var(--ink-primary)" }}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Добавить</span>
          </button>
        </div>

        {sourceUrls.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {sourceUrls.map((url) => (
              <li
                key={url}
                className="flex items-center justify-between gap-2 rounded-[6px] border px-2.5 py-1.5 text-xs"
                style={{
                  borderColor: "var(--border-hairline)",
                  backgroundColor: "var(--bg-hover)",
                  color: "var(--ink-primary)",
                }}
              >
                <span className="truncate font-mono text-xs">{url}</span>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleRemoveSourceUrl(url)}
                  aria-label={`Удалить ссылку ${url}`}
                  className="ex-focus-ring shrink-0 rounded p-0.5 transition-colors hover:text-[var(--dot-danger)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Редактор тарифов */}
      <div
        className="rounded-[8px] border p-3.5 space-y-3"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-hover)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span
              className="block text-xs font-semibold tabular-nums"
              style={{ color: "var(--ink-primary)" }}
            >
              Тарифы участия ({tariffs.length})
            </span>
            <span className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Все цены в базе приводятся к единому базису с НДС 20%
            </span>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleAddTariff}
            className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer disabled:opacity-45"
            style={{ color: "var(--ink-primary)" }}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Добавить тариф</span>
          </button>
        </div>

        {tariffs.length === 0 ? (
          <p
            className="rounded-[6px] border border-dashed px-3 py-4 text-center text-xs"
            style={{
              borderColor: "var(--border-control)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-muted)",
            }}
          >
            Тарифы пока не добавлены. Без тарифа с известной стоимостью карточка
            останется в статусе «Нужны данные».
          </p>
        ) : (
          <div className="space-y-3">
            {tariffs.map((row, idx) => {
              const numericInput = Number(
                row.priceInput.replace(/\s+/g, "").replace(",", ".")
              );
              const vatPreviewAmount =
                row.priceMode === "paid" &&
                !row.is_vat_included &&
                row.priceInput.trim() !== "" &&
                Number.isFinite(numericInput) &&
                numericInput > 0
                  ? Math.round(numericInput * VAT_RATE * 100) / 100
                  : null;

              return (
                <div
                  key={row.localKey}
                  className="rounded-[8px] border p-3 space-y-2.5"
                  style={{
                    borderColor: "var(--border-hairline)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-semibold tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Тариф #{idx + 1}
                    </span>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleRemoveTariff(row.localKey)}
                      aria-label={`Удалить тариф #${idx + 1}`}
                      className="ex-btn-ghost ex-focus-ring inline-flex items-center gap-1 px-2 py-0.5 text-xs hover:text-[var(--dot-danger)] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                      <span>Удалить</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        disabled={isSubmitting}
                        value={row.tariff_name}
                        onChange={(e) =>
                          handleUpdateTariff(row.localKey, {
                            tariff_name: e.target.value,
                          })
                        }
                        placeholder="Название тарифа (напр., Посетитель Стандарт)"
                        className="ex-input h-8 w-full px-2.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <CustomSelect
                        value={row.participation_role}
                        onChange={(val) =>
                          handleUpdateTariff(row.localKey, {
                            participation_role: val,
                          })
                        }
                        options={ROLE_SELECT_OPTIONS}
                        disabled={isSubmitting}
                        ariaLabel={`Роль участия для тарифа #${idx + 1}`}
                        className="w-full"
                        buttonClassName="w-full h-8 text-xs"
                      />
                    </div>
                  </div>

                  {/* Режим цены: Платный / Бесплатно / По запросу */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "paid", label: "Платный (₽)" },
                        { id: "free", label: "Бесплатно (0 ₽)" },
                        { id: "on_request", label: "По запросу" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isSubmitting}
                        data-active={row.priceMode === opt.id}
                        onClick={() =>
                          handleUpdateTariff(row.localKey, {
                            priceMode: opt.id,
                            ...(opt.id !== "paid"
                              ? { is_vat_included: true }
                              : {}),
                          })
                        }
                        className="ex-chip-toggle ex-focus-ring px-2.5 py-1 text-xs font-medium cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {row.priceMode === "paid" && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                        <div className="sm:col-span-6">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            disabled={isSubmitting}
                            value={row.priceInput}
                            onChange={(e) =>
                              handleUpdateTariff(row.localKey, {
                                priceInput: e.target.value,
                              })
                            }
                            placeholder="Стоимость в рублях, напр. 95000"
                            className="ex-input h-8 w-full px-2.5 text-xs tabular-nums"
                          />
                        </div>
                        <div className="sm:col-span-6 flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSubmitting}
                            data-active={row.is_vat_included}
                            onClick={() =>
                              handleUpdateTariff(row.localKey, {
                                is_vat_included: true,
                              })
                            }
                            className="ex-chip-toggle ex-focus-ring flex-1 h-8 px-2 text-xs font-medium cursor-pointer"
                          >
                            С НДС
                          </button>
                          <button
                            type="button"
                            disabled={isSubmitting}
                            data-active={!row.is_vat_included}
                            onClick={() =>
                              handleUpdateTariff(row.localKey, {
                                is_vat_included: false,
                              })
                            }
                            className="ex-chip-toggle ex-focus-ring flex-1 h-8 px-2 text-xs font-medium cursor-pointer"
                          >
                            + НДС 20%
                          </button>
                        </div>
                      </div>

                      {vatPreviewAmount !== null && (
                        <p
                          className="text-xs tabular-nums"
                          style={{ color: "var(--accent)" }}
                        >
                          Итого с НДС 20%:{" "}
                          <strong className="font-semibold">
                            {formatRub(vatPreviewAmount)}
                          </strong>{" "}
                          (будет сохранено в базу с НДС)
                        </p>
                      )}
                    </div>
                  )}

                  <textarea
                    rows={2}
                    disabled={isSubmitting}
                    value={row.included_benefits}
                    onChange={(e) =>
                      handleUpdateTariff(row.localKey, {
                        included_benefits: e.target.value,
                      })
                    }
                    placeholder="Что включено в тариф (доступ на сессии, материалы, нетворкинг, слот доклада)..."
                    className="ex-input w-full p-2 text-xs leading-relaxed scrollbar-thin"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Полный регламент */}
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="event-editor-regulation"
            className="block text-xs font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Полный регламент и программа
          </label>
          <span
            className="text-xs tabular-nums"
            style={{ color: "var(--ink-muted)" }}
          >
            {regulationLength > 0 ? `${regulationLength} симв.` : ""}
          </span>
        </div>
        <textarea
          id="event-editor-regulation"
          name="full_regulation_markdown"
          rows={5}
          disabled={isSubmitting}
          value={fullRegulation}
          onChange={(e) => setFullRegulation(e.target.value)}
          placeholder="Подробная программа, расписание, требования к спикерам, условия оплаты, отмены и замены участника..."
          className="ex-input w-full p-2.5 font-mono text-xs leading-relaxed placeholder:font-sans scrollbar-thin"
        />
      </div>

      {/* Кнопки сохранения / отмены */}
      <div
        className="flex flex-col-reverse gap-2 border-t pt-3.5 sm:flex-row sm:items-center sm:justify-end"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onCancel}
          className="ex-control ex-focus-ring inline-flex h-9 items-center justify-center px-4 text-xs font-medium cursor-pointer disabled:opacity-45"
          style={{ color: "var(--ink-primary)" }}
        >
          Отмена
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center justify-center gap-1.5 px-4 text-xs font-medium cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Сохранение...</span>
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span>
                {mode === "edit" ? "Сохранить изменения" : "Создать площадку"}
              </span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
