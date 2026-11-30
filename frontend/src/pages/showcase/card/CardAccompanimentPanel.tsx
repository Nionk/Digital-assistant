import * as React from "react";
import { Check } from "lucide-react";
import { AGENCY_SERVICES_STAGE_09 } from "@/lib/formatters";

interface CardAccompanimentPanelProps {
  effectiveAgencyServices: string[];
  interestedNote: string;
  isReacting: boolean;
  onToggleService: (serviceTag: string) => void;
  onChangeInterestedNote: (note: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

/** Раскрываемая панель выбора задач сопровождения агентства (Этап 09) на карточке витрины. */
export function CardAccompanimentPanel({
  effectiveAgencyServices,
  interestedNote,
  isReacting,
  onToggleService,
  onChangeInterestedNote,
  onClose,
  onSubmit,
}: CardAccompanimentPanelProps) {
  const noteInputId = React.useId();

  return (
    <div
      className="mt-3 border-t pt-3 space-y-2.5 text-xs"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="font-semibold"
          style={{ color: "var(--ink-primary)" }}
        >
          Помощь агентства на мероприятии
        </span>
        <button
          type="button"
          onClick={onClose}
          className="ex-btn-ghost ex-focus-ring px-1.5 py-0.5 text-xs cursor-pointer"
        >
          Свернуть
        </button>
      </div>

      <div className="space-y-1.5">
        {AGENCY_SERVICES_STAGE_09.map((srv) => {
          const checked = effectiveAgencyServices.includes(srv.shortTag);
          return (
            <label
              key={srv.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-[6px] border p-2.5 transition-colors"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: checked
                  ? "var(--border-strong)"
                  : "var(--border-hairline)",
              }}
            >
              <input
                type="checkbox"
                name={`agency_service_${srv.id}`}
                checked={checked}
                onChange={() => onToggleService(srv.shortTag)}
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                style={{ accentColor: "var(--cta-bg)" }}
              />
              <div className="min-w-0 flex-1">
                <span
                  className="block font-medium leading-snug"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {srv.title}
                </span>
                <span
                  className="mt-0.5 block text-xs leading-snug"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {srv.subtitle}
                </span>
              </div>
            </label>
          );
        })}
      </div>

      <input
        id={noteInputId}
        name="accompaniment_note"
        type="text"
        value={interestedNote}
        onChange={(e) => onChangeInterestedNote(e.target.value)}
        placeholder="Комментарий куратору (необязательно)…"
        aria-label="Комментарий куратору по опциям сопровождения"
        className="ex-input h-8 w-full px-2.5 text-xs"
      />

      <button
        type="button"
        disabled={isReacting}
        onClick={onSubmit}
        className="ex-btn-cta ex-focus-ring inline-flex h-8 w-full items-center justify-center gap-1.5 px-3 text-xs font-semibold cursor-pointer disabled:opacity-45"
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
        <span>Сохранить опции</span>
      </button>
    </div>
  );
}
