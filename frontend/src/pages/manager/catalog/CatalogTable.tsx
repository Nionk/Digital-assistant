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

interface CatalogTableProps {
  events: CatalogEventItemOut[];
  todayIso: string;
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
  return { label: "В архиве", tone: "neutral" };
}

export function CatalogTable({
  events,
  todayIso,
  selectedEventId,
  copiedEventId,
  onSelectEvent,
  onCopyLocation,
}: CatalogTableProps) {
  return (
    <motion.div
      key="catalog-table"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className="ex-sheet overflow-hidden"
    >
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className="border-b text-xs font-medium select-none"
              style={{
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--bg-hover)",
                color: "var(--ink-muted)",
              }}
            >
              <th className="py-3 pl-4 pr-3 font-medium w-40">Сроки</th>
              <th className="py-3 px-3 font-medium">Мероприятие и темы</th>
              <th className="py-3 px-3 font-medium w-52">Локация и формат</th>
              <th className="py-3 px-3 font-medium w-36">Роли</th>
              <th className="py-3 px-3 font-medium w-44">Стоимость</th>
              <th className="py-3 pl-3 pr-4 font-medium w-44">Статус</th>
            </tr>
          </thead>

          <tbody
            className="divide-y text-xs"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {events.map((ev) => {
              const unifiedDate = formatEventDateUnified(
                ev.start_date,
                ev.end_date
              );
              const countdown = formatEventCountdown(
                ev.start_date,
                ev.end_date
              );
              const formatLabel =
                FORMAT_LABELS[ev.event_format] || ev.event_format;
              const locationLabel = ev.is_online
                ? "Онлайн"
                : ev.city || "Россия";
              const priceSummary = getEventPriceSummary(ev);
              const roles = getEventRoles(ev);
              const isPast = isPastEvent(ev, todayIso);
              const isSelected = selectedEventId === ev.event_id;
              const status = resolveStatusMeta(ev, isPast);

              const priceColor =
                priceSummary.minPrice === 0
                  ? "var(--dot-success)"
                  : priceSummary.minPrice === null
                    ? "var(--ink-muted)"
                    : "var(--ink-primary)";

              return (
                <tr
                  key={ev.event_id}
                  onClick={() => onSelectEvent(ev.event_id)}
                  className={cn(
                    "group cursor-pointer transition-colors duration-150 hover:bg-[var(--bg-hover)]",
                    isPast && !isSelected && "opacity-70 hover:opacity-100"
                  )}
                  style={{
                    borderColor: "var(--border-hairline)",
                    backgroundColor: isSelected
                      ? "var(--accent-soft)"
                      : undefined,
                  }}
                >
                  {/* 1. Сроки (единая строка + обратный отсчёт) */}
                  <td className="py-3.5 pl-4 pr-3 align-middle tabular-nums whitespace-nowrap">
                    <div
                      className="font-semibold"
                      style={{
                        color: isSelected
                          ? "var(--accent)"
                          : "var(--ink-primary)",
                      }}
                    >
                      {unifiedDate}
                    </div>
                    <div
                      className="mt-0.5 text-xs"
                      style={{
                        color: countdown.isOngoing
                          ? "var(--dot-success)"
                          : "var(--ink-muted)",
                      }}
                    >
                      {countdown.countdownLabel}
                    </div>
                  </td>

                  {/* 2. Мероприятие и темы */}
                  <td className="py-3.5 px-3 align-middle">
                    <div className="min-w-0 max-w-lg">
                      <div
                        title={ev.canonical_title}
                        className="text-[13px] font-semibold leading-snug line-clamp-1 transition-colors duration-150 group-hover:text-[var(--accent)]"
                        style={{
                          color: isSelected
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                        }}
                      >
                        {ev.canonical_title}
                      </div>

                      {ev.themes.length > 0 && (
                        <p
                          title={ev.themes.join(" · ")}
                          className="mt-0.5 truncate text-xs"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {ev.themes.slice(0, 3).join(" · ")}
                          {ev.themes.length > 3 && (
                            <span
                              className="ml-1 tabular-nums"
                              style={{ color: "var(--accent)" }}
                            >
                              +{ev.themes.length - 3}
                            </span>
                          )}
                        </p>
                      )}

                      {ev.missing_data_warnings.length > 0 && (
                        <div className="mt-1">
                          <CatalogWarningsBadge
                            warnings={ev.missing_data_warnings}
                          />
                        </div>
                      )}
                    </div>
                  </td>

                  {/* 3. Локация и формат */}
                  <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                    <div className="flex flex-col items-start gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => onCopyLocation(e, ev)}
                        title={
                          ev.is_online
                            ? "Онлайн (клик — скопировать)"
                            : `Клик — скопировать адрес: ${ev.city || ""}${ev.venue ? `, ${ev.venue}` : ""}`
                        }
                        className="ex-focus-ring group/loc -ml-1 inline-flex items-center gap-1.5 rounded-[4px] px-1 py-0.5 text-xs font-medium transition-colors duration-150 hover:bg-[var(--bg-well)] cursor-pointer select-none text-left"
                        style={{ color: "var(--ink-primary)" }}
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
                        <span className="truncate max-w-[160px]">
                          {locationLabel}
                          {!ev.is_online && ev.venue ? ` (${ev.venue})` : ""}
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

                      <span
                        className="text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {formatLabel}
                      </span>
                    </div>
                  </td>

                  {/* 4. Роли (бесрамочный текст) */}
                  <td className="py-3.5 px-3 align-middle">
                    {roles.length > 0 ? (
                      <span
                        className="text-xs"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {roles.map((r) => CATALOG_ROLE_LABELS[r]).join(" · ")}
                      </span>
                    ) : (
                      <span
                        className="text-xs"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Не указаны
                      </span>
                    )}
                  </td>

                  {/* 5. Стоимость и число тарифов */}
                  <td className="py-3.5 px-3 align-middle whitespace-nowrap tabular-nums">
                    <div
                      className="font-semibold text-[13px]"
                      style={{ color: priceColor }}
                    >
                      {priceSummary.label}
                    </div>
                    {priceSummary.subLabel && (
                      <div
                        className="text-xs leading-tight"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {priceSummary.subLabel}
                      </div>
                    )}
                    <div
                      className="mt-0.5 text-xs"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {ev.tariffs.length}{" "}
                      {pluralizeRu(ev.tariffs.length, [
                        "тариф",
                        "тарифа",
                        "тарифов",
                      ])}
                    </div>
                  </td>

                  {/* 6. Статус + стрелка перехода по hover */}
                  <td className="py-3.5 pl-3 pr-4 align-middle whitespace-nowrap">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-medium"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          <StatusDot tone={status.tone} size="md" />
                          <span>{status.label}</span>
                        </span>

                        {ev.missing_fields_count > 0 && (
                          <div
                            title={
                              ev.missing_fields_labels.join(" • ") ||
                              `Незаполненных полей: ${ev.missing_fields_count}`
                            }
                            className="mt-0.5 text-xs tabular-nums cursor-help"
                            style={{ color: "var(--dot-warning)" }}
                          >
                            Пропусков: {ev.missing_fields_count}
                          </div>
                        )}
                      </div>

                      <ArrowRight
                        className="h-4 w-4 shrink-0 opacity-40 transition-transform duration-150 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:text-[var(--accent)]"
                        style={{ color: "var(--ink-muted)" }}
                        strokeWidth={1.85}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </motion.div>
  );
}
