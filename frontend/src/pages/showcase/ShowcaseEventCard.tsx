import * as React from "react";
import {
  Check,
  ChevronDown,
  Copy,
  MessageSquareText,
} from "lucide-react";
import type { ShowcaseEventItemOut } from "@/api/types";
import { StatusDot } from "@/components/ui/status-dot";
import {
  formatReactionComment,
  parseClientComment,
} from "@/lib/accompaniment";
import { copyTextToClipboard } from "@/lib/clipboard";
import {
  FORMAT_LABELS,
  ROLE_BADGE_LABELS,
  formatEventCountdown,
  formatEventDateUnified,
  formatRub,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { CardAccompanimentPanel } from "./card/CardAccompanimentPanel";
import {
  CardReplacementPanel,
  mergeReplaceQuickReason,
} from "./card/CardReplacementPanel";

interface ShowcaseEventCardProps {
  item: ShowcaseEventItemOut;
  selectedAgencyServices: string[] | undefined;
  onToggleAgencyService: (serviceTag: string) => void;
  onReact: (reaction: "interested" | "rejected", comment?: string) => void;
  isReacting: boolean;
  onOpenRegulationDrawer: (initialQuestion?: string) => void;
}

export function ShowcaseEventCard({
  item,
  selectedAgencyServices,
  onToggleAgencyService,
  onReact,
  isReacting,
  onOpenRegulationDrawer,
}: ShowcaseEventCardProps) {
  const parsedComment = React.useMemo(
    () => parseClientComment(item.client_comment),
    [item.client_comment]
  );

  const [activeExpandPanel, setActiveExpandPanel] = React.useState<
    "none" | "accompaniment" | "replace"
  >("none");
  const [replaceComment, setReplaceComment] = React.useState(
    item.client_reaction === "rejected" ? parsedComment.freeNote : ""
  );
  const [interestedNote, setInterestedNote] = React.useState(
    item.client_reaction === "interested" ? parsedComment.freeNote : ""
  );
  const [hasClearedInitialServices, setHasClearedInitialServices] =
    React.useState(false);
  const [copiedAddress, setCopiedAddress] = React.useState(false);

  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevRejectedNoteRef = React.useRef(
    item.client_reaction === "rejected" ? parsedComment.freeNote : ""
  );
  const prevInterestedNoteRef = React.useRef(
    item.client_reaction === "interested" ? parsedComment.freeNote : ""
  );

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    const nextRejectedNote =
      item.client_reaction === "rejected" ? parsedComment.freeNote : "";
    if (nextRejectedNote !== prevRejectedNoteRef.current) {
      prevRejectedNoteRef.current = nextRejectedNote;
      if (activeExpandPanel !== "replace") {
        setReplaceComment(nextRejectedNote);
      }
    }

    const nextInterestedNote =
      item.client_reaction === "interested" ? parsedComment.freeNote : "";
    if (nextInterestedNote !== prevInterestedNoteRef.current) {
      prevInterestedNoteRef.current = nextInterestedNote;
      if (activeExpandPanel !== "accompaniment") {
        setInterestedNote(nextInterestedNote);
      }
    }
  }, [item.client_reaction, parsedComment.freeNote, activeExpandPanel]);

  React.useEffect(() => {
    if (selectedAgencyServices !== undefined) {
      setHasClearedInitialServices(false);
    }
  }, [selectedAgencyServices]);

  const effectiveAgencyServices = React.useMemo(() => {
    if (selectedAgencyServices !== undefined) return selectedAgencyServices;
    if (hasClearedInitialServices) return [];
    return parsedComment.parsedServices;
  }, [
    selectedAgencyServices,
    hasClearedInitialServices,
    parsedComment.parsedServices,
  ]);

  const handleToggleService = (serviceTag: string) => {
    if (selectedAgencyServices !== undefined) {
      onToggleAgencyService(serviceTag);
      return;
    }
    const next = effectiveAgencyServices.includes(serviceTag)
      ? effectiveAgencyServices.filter((t) => t !== serviceTag)
      : [...effectiveAgencyServices, serviceTag];
    if (next.length === 0) {
      setHasClearedInitialServices(true);
      return;
    }
    setHasClearedInitialServices(false);
    for (const tag of next) {
      onToggleAgencyService(tag);
    }
  };

  const dateLine = formatEventDateUnified(item.start_date, item.end_date);
  const { countdownLabel, durationText } = formatEventCountdown(
    item.start_date,
    item.end_date
  );
  const formatText = FORMAT_LABELS[item.event_format] || "Мероприятие";
  const locationText = item.is_online ? "Онлайн" : item.city || "Россия";

  const isInterested = item.client_reaction === "interested";
  const isRejected = item.client_reaction === "rejected";

  const cleanClientComment = React.useMemo(() => {
    if (parsedComment.freeNote) return parsedComment.freeNote;
    if (!isInterested && parsedComment.parsedServices.length > 0) {
      return parsedComment.parsedServices.join(", ");
    }
    return null;
  }, [parsedComment, isInterested]);

  const handleCopyAddress = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const addressToCopy = item.venue
      ? `${item.venue}${item.city ? `, ${item.city}` : ""}`
      : item.city || (item.is_online ? "Онлайн-мероприятие" : "Россия");

    const ok = await copyTextToClipboard(addressToCopy, {
      successMessage: `Адрес скопирован: ${addressToCopy}`,
    });
    if (!ok) return;
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    setCopiedAddress(true);
    copyTimerRef.current = setTimeout(() => {
      setCopiedAddress(false);
    }, 2200);
  };

  const handleApproveClick = () => {
    if (isInterested) {
      setActiveExpandPanel((prev) =>
        prev === "accompaniment" ? "none" : "accompaniment"
      );
      return;
    }
    const comment = formatReactionComment(
      effectiveAgencyServices,
      interestedNote
    );
    onReact("interested", comment);
    setActiveExpandPanel("accompaniment");
  };

  const handleSendAccompanimentUpdate = () => {
    const comment =
      formatReactionComment(effectiveAgencyServices, interestedNote) ?? "";
    onReact("interested", comment);
    setActiveExpandPanel("none");
  };

  const handleSubmitReplacement = (reasonText?: string) => {
    const finalComment = (reasonText ?? replaceComment).trim();
    onReact("rejected", finalComment || "Запрошена замена площадки");
    setActiveExpandPanel("none");
  };

  return (
    <article
      className={cn(
        "ex-card-lift flex h-full w-full flex-col justify-between overflow-hidden",
        isRejected && "opacity-75"
      )}
    >
      {/* Основное тело карточки */}
      <div className="flex flex-1 flex-col p-5">
        {/* Верхняя архитектурная строка: цельная дата + отсчёт слева, город + формат справа */}
        <div
          className="flex items-start justify-between gap-3 border-b pb-3.5"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="min-w-0 tabular-nums">
            <div
              className="text-[16px] font-semibold leading-snug tracking-tight"
              style={{ color: "var(--ink-primary)" }}
            >
              {dateLine}
            </div>
            <div
              className="mt-0.5 text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              {countdownLabel} · {durationText}
            </div>
          </div>

          <div className="shrink-0 text-right text-xs">
            <button
              type="button"
              onClick={handleCopyAddress}
              title="Нажмите, чтобы скопировать адрес площадки"
              className="group/loc ex-focus-ring inline-flex items-center justify-end gap-1 rounded-[4px] font-medium leading-snug cursor-pointer transition-colors"
              style={{ color: "var(--ink-primary)" }}
            >
              {copiedAddress ? (
                <>
                  <Check
                    className="h-3 w-3 shrink-0"
                    style={{ color: "var(--dot-success)" }}
                    strokeWidth={2.5}
                  />
                  <span style={{ color: "var(--dot-success)" }}>
                    Скопировано
                  </span>
                </>
              ) : (
                <>
                  <span className="max-w-[130px] truncate">{locationText}</span>
                  <Copy
                    className="h-2.5 w-2.5 shrink-0 opacity-0 transition-opacity group-hover/loc:opacity-75"
                    style={{ color: "var(--ink-muted)" }}
                    strokeWidth={1.75}
                  />
                </>
              )}
            </button>
            <div
              className="mt-0.5"
              style={{ color: "var(--ink-muted)" }}
            >
              {formatText}
            </div>
          </div>
        </div>

        {/* Контент карточки */}
        <div className="flex flex-1 flex-col pt-4">
          {/* Роль (без рамки!) + статусная 7px точка реакции */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span style={{ color: "var(--ink-muted)" }}>
              {ROLE_BADGE_LABELS[item.participation_role]}
            </span>

            {isInterested && (
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{ color: "var(--ink-primary)" }}
              >
                <StatusDot tone="success" />
                <span>В плане</span>
              </span>
            )}
            {isRejected && (
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{ color: "var(--ink-primary)" }}
              >
                <StatusDot tone="danger" />
                <span>Замена</span>
              </span>
            )}
          </div>

          {/* Название площадки в прямом IBM Plex Serif */}
          <h3
            className="mt-2 font-serif text-[19px] font-semibold leading-snug"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.canonical_title}
          </h3>

          {/* Площадка и темы (спокойная мета-строка) */}
          {(item.venue || item.themes.length > 0) && (
            <div
              className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              {item.venue && (
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  title="Скопировать адрес площадки"
                  className="truncate max-w-full text-left hover:underline underline-offset-2 cursor-pointer"
                >
                  {item.venue}
                </button>
              )}
              {item.venue && item.themes.length > 0 && (
                <span aria-hidden="true">·</span>
              )}
              {item.themes.length > 0 && (
                <span className="truncate">
                  {item.themes.slice(0, 3).join(" · ")}
                </span>
              )}
            </div>
          )}

          {/* Обоснование подбора без тяжёлой внутренней коробки */}
          {item.ai_rationale && (
            <p
              className="mt-3 text-xs leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              {item.ai_rationale}
            </p>
          )}

          {/* Прижатый к низу ценовой блок и тактильная кнопка регламента */}
          <div className="mt-auto pt-5">
            <div
              className="flex items-baseline justify-between gap-3 border-t pt-3.5 tabular-nums"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <span
                className="truncate text-xs"
                style={{ color: "var(--ink-muted)" }}
                title={item.tariff_name}
              >
                {item.tariff_name}
              </span>
              <span
                className="shrink-0 text-lg font-bold"
                style={{
                  color:
                    item.price === 0
                      ? "var(--dot-success)"
                      : "var(--ink-primary)",
                }}
              >
                {formatRub(item.price)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onOpenRegulationDrawer()}
              className="ex-action-soft ex-focus-ring mt-3 flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium cursor-pointer"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <MessageSquareText
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--accent)" }}
                  strokeWidth={1.8}
                />
                <span className="truncate">Условия тарифа и вопросы</span>
              </span>
              <span className="ex-arrow shrink-0 font-semibold">→</span>
            </button>
          </div>
        </div>
      </div>

      {/* Нижняя панель действий (--bg-hover) */}
      <div
        className="border-t p-4"
        style={{
          borderColor: "var(--border-hairline)",
          backgroundColor: "var(--bg-hover)",
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isReacting}
            onClick={handleApproveClick}
            className={cn(
              "ex-focus-ring inline-flex h-9 w-full items-center justify-center gap-1.5 px-3 text-xs font-semibold cursor-pointer disabled:opacity-45",
              isInterested ? "ex-control" : "ex-btn-cta"
            )}
          >
            {isInterested ? (
              <>
                <StatusDot tone="success" />
                <span>В плане</span>
              </>
            ) : (
              <span>Добавить в план</span>
            )}
          </button>

          <button
            type="button"
            disabled={isReacting}
            onClick={() =>
              setActiveExpandPanel((prev) =>
                prev === "replace" ? "none" : "replace"
              )
            }
            className="ex-control ex-focus-ring inline-flex h-9 w-full items-center justify-center gap-1.5 px-3 text-xs font-medium cursor-pointer disabled:opacity-45"
          >
            {isRejected ? (
              <>
                <StatusDot tone="danger" />
                <span>Замена</span>
              </>
            ) : (
              <span>Заменить</span>
            )}
          </button>
        </div>

        {/* Компактный триггер опций сопровождения агентства */}
        {activeExpandPanel === "none" && (
          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveExpandPanel("accompaniment")}
              className="ex-focus-ring inline-flex items-center gap-1.5 rounded-[4px] font-medium cursor-pointer transition-colors hover:underline underline-offset-2"
              style={{
                color:
                  effectiveAgencyServices.length > 0
                    ? "var(--ink-primary)"
                    : "var(--ink-muted)",
              }}
            >
              {effectiveAgencyServices.length > 0 && (
                <StatusDot tone="success" size="sm" />
              )}
              <span>
                {effectiveAgencyServices.length > 0
                  ? `Помощь агентства (${effectiveAgencyServices.length})`
                  : "Помощь агентства на площадке"}
              </span>
              <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={1.8} />
            </button>

            {cleanClientComment && (
              <span
                className="max-w-[140px] truncate text-xs"
                style={{ color: "var(--ink-muted)" }}
                title={cleanClientComment}
              >
                {cleanClientComment}
              </span>
            )}
          </div>
        )}

        {/* Плавные CSS grid-template-rows аккордеоны (0 JS height reflow!) */}
        <div
          className="ex-acc"
          data-open={activeExpandPanel === "accompaniment"}
        >
          <div className="ex-acc-inner">
            <CardAccompanimentPanel
              effectiveAgencyServices={effectiveAgencyServices}
              interestedNote={interestedNote}
              isReacting={isReacting}
              onToggleService={handleToggleService}
              onChangeInterestedNote={setInterestedNote}
              onClose={() => setActiveExpandPanel("none")}
              onSubmit={handleSendAccompanimentUpdate}
            />
          </div>
        </div>

        <div className="ex-acc" data-open={activeExpandPanel === "replace"}>
          <div className="ex-acc-inner">
            <CardReplacementPanel
              replaceComment={replaceComment}
              isReacting={isReacting}
              onChangeReplaceComment={setReplaceComment}
              onSelectQuickReason={(reason) => {
                setReplaceComment((prev) =>
                  mergeReplaceQuickReason(prev, reason)
                );
              }}
              onSubmit={() => handleSubmitReplacement()}
              onClose={() => setActiveExpandPanel("none")}
            />
          </div>
        </div>
      </div>
    </article>
  );
}
