import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  Loader2,
  AlertCircle,
} from "lucide-react";
import type { ShowcaseEventItemOut } from "@/api/types";
import type { RegulationChatExchange } from "@/store/useShowcaseStore";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusDot } from "@/components/ui/status-dot";
import {
  ROLE_BADGE_LABELS,
  formatEventCountdown,
  formatEventDateUnified,
  formatRub,
} from "@/lib/formatters";
import { buildMergedConversation } from "./drawer/mergeConversation";
import { EventSelectorDropdown } from "./drawer/EventSelectorDropdown";
import { ChatMessageThread } from "./drawer/ChatMessageThread";
import { EventBenefitsTab } from "./drawer/EventBenefitsTab";

interface RegulationConsultantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  events: ShowcaseEventItemOut[];
  activeEvent: ShowcaseEventItemOut | null;
  onSelectEvent: (eventId: number) => void;
  initialTab?: "regulation" | "benefits";
  faqQuickChips: string[];
  exchanges: RegulationChatExchange[];
  onAskQuestion: (questionText: string) => void;
  isAsking: boolean;
  managerFullName: string;
  onApproveEvent?: (event: ShowcaseEventItemOut) => void;
  isReacting?: boolean;
  onEscalateQuestion?: (exchangeId: string, questionText: string) => void;
  escalatingExchangeId?: string | null;
  escalatedServerIds?: Record<string, boolean>;
}

export function RegulationConsultantDrawer({
  isOpen,
  onClose,
  events,
  activeEvent,
  onSelectEvent,
  initialTab = "regulation",
  faqQuickChips,
  exchanges,
  onAskQuestion,
  isAsking,
  managerFullName,
  onApproveEvent,
  isReacting,
  onEscalateQuestion,
  escalatingExchangeId = null,
  escalatedServerIds = {},
}: RegulationConsultantDrawerProps) {
  const [inputQuestion, setInputQuestion] = React.useState("");
  const [activeTab, setActiveTab] = React.useState<"regulation" | "benefits">(
    initialTab
  );

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab, activeEvent?.event_id]);

  const mergedConversation = React.useMemo(
    () =>
      buildMergedConversation(
        activeEvent?.chat_messages || [],
        exchanges,
        escalatingExchangeId,
        escalatedServerIds
      ),
    [
      activeEvent?.chat_messages,
      exchanges,
      escalatingExchangeId,
      escalatedServerIds,
    ]
  );

  if (!activeEvent) {
    return (
      <SlideOverDrawer
        isOpen={isOpen}
        onClose={onClose}
        subtitle="Состав подборки обновлён"
        title="Мероприятие больше не в пакете"
      >
        <div className="space-y-4 text-xs">
          <div
            className="rounded-[10px] border p-5 text-center"
            style={{
              backgroundColor: "var(--bg-hover)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <AlertCircle
              className="mx-auto h-7 w-7"
              style={{ color: "var(--accent)" }}
              strokeWidth={1.6}
            />
            <h3
              className="mt-3 text-sm font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              Мероприятие было обновлено или удалено куратором
            </h3>
            <p
              className="mt-1.5 leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              Выберите актуальную площадку из списка ниже или закройте панель.
            </p>
          </div>

          {events.length > 0 && (
            <div className="space-y-1.5">
              <div
                className="font-medium"
                style={{ color: "var(--ink-muted)" }}
              >
                Актуальные площадки подборки
              </div>
              {events.map((ev) => (
                <button
                  key={ev.event_id}
                  type="button"
                  onClick={() => onSelectEvent(ev.event_id)}
                  className="ex-action-soft ex-focus-ring flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <span
                      className="block truncate font-semibold"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {ev.canonical_title}
                    </span>
                    <span
                      className="mt-0.5 block tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {ev.is_online ? "Онлайн" : ev.city} ·{" "}
                      {formatEventDateUnified(ev.start_date, ev.end_date)}
                    </span>
                  </div>
                  <span className="ex-arrow shrink-0 font-semibold">→</span>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="ex-control ex-focus-ring h-9 w-full text-xs font-medium cursor-pointer"
          >
            Закрыть панель
          </button>
        </div>
      </SlideOverDrawer>
    );
  }

  const parenIndex = managerFullName.indexOf("(");
  const cleanManagerName = (
    parenIndex !== -1 ? managerFullName.slice(0, parenIndex) : managerFullName
  ).trim();

  const dateLine = formatEventDateUnified(
    activeEvent.start_date,
    activeEvent.end_date
  );
  const { countdownLabel } = formatEventCountdown(
    activeEvent.start_date,
    activeEvent.end_date
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputQuestion.trim();
    if (trimmed.length < 3 || isAsking) return;
    onAskQuestion(trimmed);
    setInputQuestion("");
  };

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      subtitle="Консультант по регламенту"
      title={activeEvent.canonical_title}
      headerSelector={
        events.length > 1 ? (
          <EventSelectorDropdown
            isDrawerOpen={isOpen}
            events={events}
            activeEvent={activeEvent}
            onSelectEvent={onSelectEvent}
          />
        ) : undefined
      }
      footer={
        activeTab === "regulation" ? (
          <form onSubmit={handleFormSubmit} className="space-y-1.5">
            <label
              htmlFor="regulation-question-input"
              className="block text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              Вопрос по регламенту, программе или логистике
            </label>
            <div className="flex gap-2">
              <input
                id="regulation-question-input"
                name="question_text"
                type="text"
                value={inputQuestion}
                onChange={(e) => setInputQuestion(e.target.value)}
                placeholder="Например: требования к презентации спикера…"
                className="ex-input h-9 flex-1 px-3 text-xs"
              />
              <button
                type="submit"
                disabled={isAsking || inputQuestion.trim().length < 3}
                aria-label="Отправить вопрос"
                className="ex-btn-cta ex-focus-ring inline-flex h-9 shrink-0 items-center justify-center px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                {isAsking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" strokeWidth={2} />
                )}
              </button>
            </div>
          </form>
        ) : undefined
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeEvent.event_id}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-4 text-xs"
        >
          {/* Компактная 2-строчная шапка тарифа (оставляет ~75% высоты под чат и регламент!) */}
          <div
            className="flex items-center justify-between gap-3 border-b pb-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <div className="min-w-0 flex-1">
              <div
                className="flex flex-wrap items-baseline gap-x-1.5 font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                <span className="truncate">{activeEvent.tariff_name}</span>
                <span style={{ color: "var(--ink-muted)" }}>·</span>
                <span
                  className="shrink-0 tabular-nums"
                  style={{
                    color:
                      activeEvent.price === 0
                        ? "var(--dot-success)"
                        : "var(--ink-primary)",
                  }}
                >
                  {formatRub(activeEvent.price)}
                </span>
              </div>
              <div
                className="mt-0.5 truncate tabular-nums"
                style={{ color: "var(--ink-muted)" }}
              >
                {dateLine} ({countdownLabel}) ·{" "}
                {activeEvent.is_online ? "Онлайн" : activeEvent.city} ·{" "}
                {ROLE_BADGE_LABELS[activeEvent.participation_role]}
              </div>
            </div>

            {onApproveEvent &&
              (activeEvent.client_reaction === "interested" ? (
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 font-medium"
                  style={{ color: "var(--ink-primary)" }}
                >
                  <StatusDot tone="success" />
                  <span>В плане</span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isReacting}
                  onClick={() => onApproveEvent(activeEvent)}
                  className="ex-btn-cta ex-focus-ring h-8 shrink-0 px-3 text-xs font-semibold cursor-pointer disabled:opacity-45"
                >
                  В план
                </button>
              ))}
          </div>

          {/* Переключатель вкладок */}
          <SegmentedControl
            value={activeTab}
            options={[
              {
                value: "regulation",
                label: "Консультант",
                badge: mergedConversation.items.length || undefined,
              },
              {
                value: "benefits",
                label: "Условия и программа",
              },
            ]}
            onChange={setActiveTab}
            layoutId="showcaseDrawerTabPill"
            fullWidth
            size="md"
            ariaLabel="Разделы панели консультанта"
          />

          {activeTab === "benefits" ? (
            <EventBenefitsTab
              activeEvent={activeEvent}
              onSwitchToRegulationTab={() => setActiveTab("regulation")}
            />
          ) : (
            <ChatMessageThread
              activeEventTitle={activeEvent.canonical_title}
              faqQuickChips={faqQuickChips}
              mergedConversation={mergedConversation}
              cleanManagerName={cleanManagerName}
              isAsking={isAsking}
              onAskQuestion={onAskQuestion}
              onEscalateQuestion={onEscalateQuestion}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </SlideOverDrawer>
  );
}
