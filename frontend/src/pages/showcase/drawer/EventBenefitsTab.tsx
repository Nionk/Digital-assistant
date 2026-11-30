import { MessageSquareText } from "lucide-react";
import type { ShowcaseEventItemOut } from "@/api/types";
import { FORMAT_LABELS } from "@/lib/formatters";

interface EventBenefitsTabProps {
  activeEvent: ShowcaseEventItemOut;
  onSwitchToRegulationTab: () => void;
}

/** Вкладка условий тарифа, программы, тематических треков и обоснования подборки. */
export function EventBenefitsTab({
  activeEvent,
  onSwitchToRegulationTab,
}: EventBenefitsTabProps) {
  return (
    <div className="space-y-4 text-xs">
      <section
        className="rounded-[10px] border p-4 space-y-3"
        style={{
          backgroundColor: "var(--bg-hover)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div
          className="flex items-center justify-between gap-2 border-b pb-2.5"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <span
            className="font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Программа и фокус площадки
          </span>
          <span style={{ color: "var(--ink-muted)" }}>
            {FORMAT_LABELS[activeEvent.event_format] || activeEvent.event_format}
          </span>
        </div>

        <p
          className="leading-relaxed"
          style={{ color: "var(--ink-secondary)" }}
        >
          {activeEvent.summary}
        </p>

        {activeEvent.themes.length > 0 && (
          <div
            className="border-t pt-2.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span
              className="block font-medium mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Темы мероприятия
            </span>
            <p style={{ color: "var(--ink-primary)" }}>
              {activeEvent.themes.join(" · ")}
            </p>
          </div>
        )}
      </section>

      {activeEvent.included_benefits && (
        <section
          className="rounded-[10px] border p-4 space-y-1.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <span
            className="block font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Что входит в тариф «{activeEvent.tariff_name}»
          </span>
          <p
            className="whitespace-pre-line leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            {activeEvent.included_benefits}
          </p>
        </section>
      )}

      {activeEvent.ai_rationale && (
        <section
          className="border-l-2 pl-3.5 py-0.5 space-y-1"
          style={{ borderColor: "var(--accent)" }}
        >
          <span
            className="block font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            Почему площадка включена в подборку
          </span>
          <p
            className="leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            {activeEvent.ai_rationale}
          </p>
        </section>
      )}

      <button
        type="button"
        onClick={onSwitchToRegulationTab}
        className="ex-action-soft ex-focus-ring flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <MessageSquareText
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: "var(--accent)" }}
            strokeWidth={1.8}
          />
          <span>Задать вопрос консультанту по регламенту</span>
        </span>
        <span className="ex-arrow font-semibold">→</span>
      </button>
    </div>
  );
}
