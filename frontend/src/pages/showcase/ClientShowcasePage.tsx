import * as React from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { AlertCircle } from "lucide-react";
import {
  useAskRegulationMutation,
  useClientReactionMutation,
  useEscalateQuestionMutation,
  usePublicShowcase,
} from "@/api/queries";
import {
  useShowcaseStore,
  type ShowcaseRoleFilter,
} from "@/store/useShowcaseStore";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusDot } from "@/components/ui/status-dot";
import { checkDateConflicts } from "@/lib/formatters";
import { ShowcaseExecutiveHeader } from "./ShowcaseExecutiveHeader";
import { ShowcaseEventCard } from "./ShowcaseEventCard";
import { RegulationConsultantDrawer } from "./RegulationConsultantDrawer";
import { AgencyWorkflowStepsSection } from "./AgencyWorkflowStepsSection";

export function ClientShowcasePage() {
  const { magicToken } = useParams<{ magicToken: string }>();
  const {
    data: showcase,
    isLoading,
    isError,
  } = usePublicShowcase(magicToken, 10000);

  const reactionMutation = useClientReactionMutation(magicToken || "");
  const askMutation = useAskRegulationMutation(magicToken || "");
  const escalateMutation = useEscalateQuestionMutation(magicToken || "");

  const {
    roleFilter,
    activeDrawerEventId,
    drawerInitialTab,
    chatByEventId,
    selectedAgencyServicesByItem,
    bindMagicToken,
    setRoleFilter,
    openEventDrawer,
    closeEventDrawer,
    startQuestionExchange,
    completeQuestionExchange,
    failQuestionExchange,
    setExchangeEscalating,
    setExchangeEscalated,
    toggleAgencyServiceForItem,
  } = useShowcaseStore();

  const [escalatingServerId, setEscalatingServerId] = React.useState<
    string | null
  >(null);
  const [escalatedServerIds, setEscalatedServerIds] = React.useState<
    Record<string, boolean>
  >({});

  React.useEffect(() => {
    if (magicToken) {
      bindMagicToken(magicToken);
      setEscalatingServerId(null);
      setEscalatedServerIds({});
    }
  }, [magicToken, bindMagicToken]);

  const items = React.useMemo(() => showcase?.items || [], [showcase?.items]);

  const pendingSelectionItemId = reactionMutation.isPending
    ? (reactionMutation.variables?.selectionItemId ?? null)
    : null;

  const filteredItems = items.filter((item) => {
    if (roleFilter === "all") return true;
    return item.participation_role === roleFilter;
  });

  const conflictSummary = React.useMemo(
    () =>
      checkDateConflicts(
        items.map((item) => ({
          event_id: item.event_id,
          canonical_title: item.canonical_title,
          start_date: item.start_date,
          end_date: item.end_date,
          is_online: item.is_online,
          city: item.city,
        }))
      ),
    [items]
  );

  // Показываем в фильтре ролей только «Все» + роли, реально присутствующие в подборке (или базовые)
  const roleOptions = React.useMemo(() => {
    const present = new Set(items.map((i) => i.participation_role));
    const opts: { value: ShowcaseRoleFilter; label: string }[] = [
      { value: "all", label: "Все" },
    ];
    if (present.has("speaker")) opts.push({ value: "speaker", label: "Спикер" });
    if (present.has("delegate"))
      opts.push({ value: "delegate", label: "Посетитель" });
    if (present.has("sponsor")) opts.push({ value: "sponsor", label: "Стенд" });
    return opts;
  }, [items]);

  const activeDrawerEvent = React.useMemo(() => {
    if (!activeDrawerEventId) return null;
    return items.find((i) => i.event_id === activeDrawerEventId) || null;
  }, [activeDrawerEventId, items]);

  const handleReactToItem = async (
    selectionItemId: number,
    reaction: "interested" | "rejected",
    comment?: string
  ) => {
    try {
      await reactionMutation.mutateAsync({
        selectionItemId,
        payload: {
          reaction,
          comment: comment !== undefined ? comment : null,
        },
      });
      if (reaction === "interested") {
        toast.success(
          comment
            ? "Мероприятие и выбранные опции подготовки сохранены"
            : "Мероприятие добавлено в ваш план участия"
        );
      } else {
        toast.success("Пожелание по замене передано вашему куратору");
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось сохранить выбор. Повторите попытку."
      );
    }
  };

  const handleAskQuestion = async (eventId: number, questionText: string) => {
    const exchangeId = `${eventId}-${Date.now()}`;
    startQuestionExchange(eventId, exchangeId, questionText);

    try {
      const res = await askMutation.mutateAsync({
        eventId,
        payload: { question_text: questionText },
      });
      completeQuestionExchange(eventId, exchangeId, res);
    } catch (err) {
      failQuestionExchange(
        eventId,
        exchangeId,
        err instanceof Error
          ? err.message
          : "Не удалось получить ответ. Попробуйте еще раз."
      );
    }
  };

  const handleEscalateQuestion = async (
    exchangeId: string,
    questionText: string
  ) => {
    if (!activeDrawerEvent) return;
    const eventId = activeDrawerEvent.event_id;
    const isServerItem = exchangeId.startsWith("server-");
    if (isServerItem) {
      setEscalatingServerId(exchangeId);
    } else {
      setExchangeEscalating(eventId, exchangeId, true);
    }

    try {
      await escalateMutation.mutateAsync({
        eventId,
        payload: { question_text: questionText },
      });
      if (isServerItem) {
        setEscalatingServerId(null);
        setEscalatedServerIds((prev) => ({ ...prev, [exchangeId]: true }));
      } else {
        setExchangeEscalated(eventId, exchangeId);
      }
      toast.success("Вопрос передан персональному куратору");
    } catch (err) {
      if (isServerItem) {
        setEscalatingServerId(null);
      } else {
        setExchangeEscalating(eventId, exchangeId, false);
      }
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось передать вопрос куратору. Попробуйте еще раз."
      );
    }
  };

  const handleOpenRegulationDrawerForCard = (
    eventId: number,
    initialQuestion?: string
  ) => {
    openEventDrawer(eventId, "regulation");
    if (initialQuestion) {
      const existing = chatByEventId[eventId] || [];
      const alreadyAsked = existing.some(
        (ex) => ex.questionText.toLowerCase() === initialQuestion.toLowerCase()
      );
      if (!alreadyAsked) {
        handleAskQuestion(eventId, initialQuestion);
      }
    }
  };

  if (isLoading) {
    return (
      <div
        data-theme="light"
        className="flex min-h-screen items-center justify-center p-6"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--ink-primary)",
        }}
      >
        <div className="ex-sheet w-full max-w-md p-8 text-center">
          <div
            className="mx-auto h-7 w-7 rounded-full border-2 animate-spin"
            style={{
              borderColor: "var(--border-control)",
              borderTopColor: "var(--accent)",
            }}
          />
          <h2 className="mt-4 font-serif text-base font-semibold">
            Загрузка персонального предложения…
          </h2>
          <p className="mt-1.5 text-xs" style={{ color: "var(--ink-muted)" }}>
            Подготавливаем календарь мероприятий и условия участия
          </p>
        </div>
      </div>
    );
  }

  if (isError || !showcase) {
    return (
      <div
        data-theme="light"
        className="flex min-h-screen items-center justify-center p-6"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--ink-primary)",
        }}
      >
        <div className="ex-sheet w-full max-w-md p-8 text-center">
          <AlertCircle
            className="mx-auto h-9 w-9"
            style={{ color: "var(--accent)" }}
            strokeWidth={1.5}
          />
          <h2 className="mt-3 font-serif text-base font-semibold">
            Страница не найдена
          </h2>
          <p
            className="mt-1.5 text-xs leading-relaxed"
            style={{ color: "var(--ink-muted)" }}
          >
            Проверьте корректность ссылки или свяжитесь с вашим персональным
            куратором.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-theme="light"
      className="relative min-h-screen pb-24 sm:pb-20 overflow-x-clip"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--ink-primary)",
      }}
    >
      <ShowcaseExecutiveHeader showcase={showcase} />

      {/* Секция рекомендованных мероприятий — открытая архитектурная сетка без внешней коробки */}
      <section
        id="showcase-events"
        className="mx-auto max-w-6xl px-4 sm:px-6 pt-3 sm:pt-4 space-y-4 scroll-mt-16"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2
              className="font-serif text-xl font-semibold"
              style={{ color: "var(--ink-primary)" }}
            >
              Рекомендовано для вас
            </h2>
            {items.length > 0 && (
              <span
                className="inline-flex items-center gap-1.5 text-xs"
                style={{
                  color: conflictSummary.hasConflict
                    ? "var(--dot-warning)"
                    : "var(--ink-muted)",
                }}
                title={conflictSummary.conflictDescription ?? undefined}
              >
                <StatusDot
                  tone={conflictSummary.hasConflict ? "warning" : "success"}
                  size="sm"
                />
                <span>
                  {conflictSummary.hasConflict
                    ? "Есть пересечение дат"
                    : "Без накладок по датам"}
                </span>
              </span>
            )}
          </div>

          {roleOptions.length > 2 && (
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                value={roleFilter}
                options={roleOptions}
                onChange={setRoleFilter}
                layoutId="showcaseRolePill"
                ariaLabel="Фильтр по роли участия"
              />
            </div>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div
            className="ex-sheet py-10 px-4 text-center text-xs"
            style={{ color: "var(--ink-muted)" }}
          >
            В подборке нет мероприятий с выбранной ролью участия
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`showcase-grid-${roleFilter}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3 items-stretch"
            >
              {filteredItems.map((item) => (
                <ShowcaseEventCard
                  key={item.selection_item_id}
                  item={item}
                  selectedAgencyServices={
                    selectedAgencyServicesByItem[item.selection_item_id]
                  }
                  onToggleAgencyService={(tag) =>
                    toggleAgencyServiceForItem(item.selection_item_id, tag)
                  }
                  onReact={(reaction, comment) =>
                    handleReactToItem(
                      item.selection_item_id,
                      reaction,
                      comment
                    )
                  }
                  isReacting={
                    pendingSelectionItemId === item.selection_item_id
                  }
                  onOpenRegulationDrawer={(initialQuestion) =>
                    handleOpenRegulationDrawerForCard(
                      item.event_id,
                      initialQuestion
                    )
                  }
                />
              ))}
            </motion.div>
          </AnimatePresence>
        )}
      </section>

      <AgencyWorkflowStepsSection />

      {/* Плавающий стеклянный FAB консультанта */}
      <AnimatePresence>
        {!activeDrawerEventId && items.length > 0 && (
          <motion.button
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            type="button"
            onClick={() => openEventDrawer(items[0].event_id, "regulation")}
            aria-label="Вопросы по условиям: регламент и консультант"
            className="ex-glass-popover ex-focus-ring fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-30 flex items-center gap-2.5 px-3.5 py-2.5 sm:px-4 text-left cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.985]"
          >
            <StatusDot tone="accent" />
            <div className="leading-tight">
              <div
                className="text-xs font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                Вопросы по условиям
              </div>
              <div
                className="hidden sm:block text-xs"
                style={{ color: "var(--ink-muted)" }}
              >
                Регламент и консультант
              </div>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      <RegulationConsultantDrawer
        isOpen={Boolean(activeDrawerEventId)}
        onClose={closeEventDrawer}
        events={items}
        activeEvent={activeDrawerEvent}
        initialTab={drawerInitialTab}
        onSelectEvent={(evId) => openEventDrawer(evId, drawerInitialTab)}
        faqQuickChips={showcase.faq_quick_chips}
        exchanges={
          activeDrawerEvent
            ? chatByEventId[activeDrawerEvent.event_id] || []
            : []
        }
        onAskQuestion={(q) => {
          if (activeDrawerEvent) {
            handleAskQuestion(activeDrawerEvent.event_id, q);
          }
        }}
        isAsking={askMutation.isPending}
        managerFullName={showcase.manager_full_name}
        onApproveEvent={(ev) => {
          const services = selectedAgencyServicesByItem[ev.selection_item_id];
          const approvalComment =
            services && services.length > 0
              ? `Опции сопровождения: ${services.join("; ")}`
              : undefined;
          handleReactToItem(ev.selection_item_id, "interested", approvalComment);
        }}
        isReacting={
          activeDrawerEvent !== null &&
          pendingSelectionItemId === activeDrawerEvent.selection_item_id
        }
        onEscalateQuestion={handleEscalateQuestion}
        escalatingExchangeId={escalatingServerId}
        escalatedServerIds={escalatedServerIds}
      />
    </div>
  );
}
