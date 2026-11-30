import type * as React from "react";
import { motion } from "framer-motion";
import { MapPin, Globe, Copy, Check, ArrowRight } from "lucide-react";
import type { CatalogEventItemOut } from "@/api/types";
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import {
  FORMAT_LABELS,
  formatEventCountdown,
  formatEventDateUnified,
  pluralizeRu,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
  CATALOG_ROLE_LABELS,
  getEventPriceSummary,
  getEventRoles,
  isPastEvent,
} from "./catalogUtils";
import { CatalogWarningsBadge } from "./CatalogWarningsBadge";

interface CatalogCardsGridProps {
  events: CatalogEventItemOut[];
  todayIso: string;
  cardCols: 2 | 3;
  selectedEventId: number | null;
  copiedEventId: number | null;
  onSelectEvent: (eventId: number) => void;
  onCopyLocation: (e: React.MouseEvent, ev: CatalogEventItemOut) => void;
}

function resolveStatusMeta(
  ev: CatalogEventItemOut,
  isPast: boolean
): { label: string; tone: StatusDotTone } {
  if (isPast) {
    return { label: "Прошло", tone: "neutral" };
  }
  if (ev.data_status === "ready") {
    return { label: "Готово к КП", tone: "success" };
  }
  if (ev.data_status === "needs_enrichment") {
    return { label: "Нужны данные", tone: "warning" };
  }
  return { label: "Архив", tone: "neutral" };
}

export function CatalogCardsGrid({
  events,
  todayIso,
  cardCols,
  selectedEventId,
  copiedEventId,
  onSelectEvent,
  onCopyLocation,
}: CatalogCardsGridProps) {
  const isLarge = cardCols === 2;

  return (
    <motion.div
      key={`catalog-cards-${cardCols}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className={cn(
        "grid grid-cols-1 gap-4",
        isLarge ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"
      )}
    >
      {events.map((ev) => {
        const unifiedDate = formatEventDateUnified(ev.start_date, ev.end_date);
        const countdown = formatEventCountdown(ev.start_date, ev.end_date);
        const formatLabel = FORMAT_LABELS[ev.event_format] || ev.event_format;
        const locationLabel = ev.is_online ? "Онлайн" : ev.city || "Россия";
        const priceSummary = getEventPriceSummary(ev);
        const roles = getEventRoles(ev);
        const isPast = isPastEvent(ev, todayIso);
        const isSelected = selectedEventId === ev.event_id;
        const status = resolveStatusMeta(ev, isPast);
        const fullAddressTitle = ev.is_online
          ? "Онлайн (клик — скопировать)"
          : `Клик — скопировать адрес: ${ev.city || ""}${ev.venue ? `, ${ev.venue}` : ""}`;

        const priceColor =
          priceSummary.minPrice === 0
            ? "var(--dot-success)"
            : priceSummary.minPrice === null
              ? "var(--ink-muted)"
              : "var(--ink-primary)";

        return (
          <article
            key={ev.event_id}
            role="button"
            tabIndex={0}
            onClick={() => onSelectEvent(ev.event_id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectEvent(ev.event_id);
              }
            }}
            className={cn(
              "ex-card-lift ex-focus-ring group flex flex-col justify-between text-left cursor-pointer",
              isLarge ? "p-5 sm:p-6" : "p-5",
              isPast && !isSelected && "opacity-70 hover:opacity-100"
            )}
            style={
              isSelected
                ? {
                  borderColor: "var(--accent)",
                  boxShadow:
                    "0 0 0 1px var(--accent-soft), var(--shadow-sheet-hover)",
                }
                : undefined
            }
          >
            {/* Верхняя и средняя части карточки */}
            <div>
              {/* 1. Единая дата + обратный отсчёт слева, минеральный статус справа */}
              <div
                className={cn(
                  "flex items-center justify-between gap-2 tabular-nums",
                  isLarge ? "text-[13px]" : "text-xs"
                )}
              >
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
                  <span
                    className="font-semibold"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {unifiedDate}
                  </span>
                  <span style={{ color: "var(--border-control)" }}>·</span>
                  <span
                    className="truncate"
                    style={{
                      color: countdown.isOngoing
                        ? "var(--dot-success)"
                        : "var(--ink-muted)",
                    }}
                  >
                    {countdown.countdownLabel}
                  </span>
                </div>

                <span
                  className="inline-flex items-center gap-1.5 shrink-0 font-medium"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <StatusDot tone={status.tone} size="md" />
                  <span>{status.label}</span>
                </span>
              </div>

              {/* 2. Заголовок площадки */}
              <h3
                title={ev.canonical_title}
                className={cn(
                  "mt-3 font-semibold tracking-[-0.01em] line-clamp-2 transition-colors duration-150 group-hover:text-[var(--accent)]",
                  isLarge
                    ? "text-[17px] leading-[1.32]"
                    : "text-[15px] leading-[1.35]"
                )}
                style={{
                  color: isSelected ? "var(--accent)" : "var(--ink-primary)",
                }}
              >
                {ev.canonical_title}
              </h3>

              {/* Локация (с быстрым копированием) · Формат */}
              <div
                className={cn(
                  "mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5",
                  isLarge ? "text-[13px]" : "text-xs"
                )}
                style={{ color: "var(--ink-muted)" }}
              >
                <button
                  type="button"
                  onClick={(e) => onCopyLocation(e, ev)}
                  title={fullAddressTitle}
                  className="ex-focus-ring group/loc -ml-1 inline-flex items-center gap-1 rounded-[4px] px-1 py-0.5 font-medium transition-colors duration-150 hover:bg-[var(--bg-hover)] cursor-pointer max-w-full"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {ev.is_online ? (
                    <Globe
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--dot-success)" }}
                      strokeWidth={1.75}
                    />
                  ) : (
                    <MapPin
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--ink-muted)" }}
                      strokeWidth={1.75}
                    />
                  )}
                  <span className="truncate">
                    {locationLabel}
                    {!ev.is_online && ev.venue ? `, ${ev.venue}` : ""}
                  </span>
                  {copiedEventId === ev.event_id ? (
                    <Check
                      className="h-3 w-3 shrink-0"
                      style={{ color: "var(--dot-success)" }}
                      strokeWidth={2}
                    />
                  ) : (
                    <Copy
                      className="h-3 w-3 shrink-0 opacity-0 group-hover/loc:opacity-100 transition-opacity duration-150"
                      style={{ color: "var(--accent)" }}
                      strokeWidth={1.75}
                    />
                  )}
                </button>
                <span aria-hidden="true">·</span>
                <span className="truncate">{formatLabel}</span>
              </div>

              {/* 3. Суть площадки */}
              {ev.summary && (
                <p
                  title={ev.summary}
                  className={cn(
                    "mt-3 leading-[1.5]",
                    isLarge
                      ? "text-[13px] line-clamp-3"
                      : "text-xs line-clamp-2"
                  )}
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {ev.summary}
                </p>
              )}

              {/* Бесрамочные темы и индикатор пропусков (только для неполных карточек) */}
              {(ev.themes.length > 0 ||
                (ev.data_status !== "ready" &&
                  (ev.missing_data_warnings.length > 0 ||
                    ev.missing_fields_count > 0))) && (
                  <div className="mt-3 space-y-1.5">
                    {ev.themes.length > 0 && (
                      <p
                        title={ev.themes.join(" · ")}
                        className={cn(
                          "truncate",
                          isLarge ? "text-[13px]" : "text-xs"
                        )}
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {ev.themes.slice(0, isLarge ? 5 : 4).join(" · ")}
                        {ev.themes.length > (isLarge ? 5 : 4) && (
                          <span
                            className="ml-1 tabular-nums"
                            style={{ color: "var(--accent)" }}
                          >
                            +{ev.themes.length - (isLarge ? 5 : 4)}
                          </span>
                        )}
                      </p>
                    )}

                  {ev.data_status !== "ready" &&
                    (ev.missing_data_warnings.length > 0 ||
                      ev.missing_fields_count > 0) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {ev.missing_data_warnings.length > 0 && (
                          <CatalogWarningsBadge
                            warnings={ev.missing_data_warnings}
                          />
                        )}
                        {ev.missing_fields_count > 0 && (
                          <span
                            title={
                              ev.missing_fields_labels.join(" • ") ||
                              `Незаполненных полей: ${ev.missing_fields_count}`
                            }
                            className="inline-flex items-center gap-1.5 text-xs tabular-nums"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            <StatusDot tone="warning" size="sm" />
                            <span>Пропусков: {ev.missing_fields_count}</span>
                          </span>
                        )}
                      </div>
                    )}
                </div>
              )}
            </div>

            {/* 4. Подвал карточки: цена + роли слева, тарифы → справа */}
            <div
              className="mt-4 flex items-end justify-between gap-3 border-t pt-3.5"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      isLarge ? "text-base" : "text-sm"
                    )}
                    style={{ color: priceColor }}
                  >
                    {priceSummary.label}
                  </span>
                  {priceSummary.subLabel && (
                    <span
                      className="text-xs truncate"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      · {priceSummary.subLabel}
                    </span>
                  )}
                </div>

                {roles.length > 0 && (
                  <p
                    className="mt-0.5 text-xs truncate"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {roles.map((r) => CATALOG_ROLE_LABELS[r]).join(" · ")}
                  </p>
                )}
              </div>

              <span
                className="inline-flex items-center gap-1 shrink-0 text-xs font-medium transition-colors duration-150 group-hover:text-[var(--accent)]"
                style={{ color: "var(--ink-secondary)" }}
              >
                <span className="tabular-nums">
                  {ev.tariffs.length}{" "}
                  {pluralizeRu(ev.tariffs.length, [
                    "тариф",
                    "тарифа",
                    "тарифов",
                  ])}
                </span>
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={1.85}
                />
              </span>
            </div>
          </article>
        );
      })}
    </motion.div>
  );
}
