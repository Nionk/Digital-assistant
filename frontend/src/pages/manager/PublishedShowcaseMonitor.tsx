import * as React from "react";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  queryKeys,
  useManagerReplyMutation,
  useSelectionActivity,
} from "@/api/queries";
import type {
  SelectionActivityOut,
  SelectionItemReactionActivity,
  ShowcaseEventItemOut,
} from "@/api/types";
import { StatusDot } from "@/components/ui/status-dot";
import { parseClientComment } from "@/lib/accompaniment";
import {
  ROLE_BADGE_LABELS,
  formatEventDateUnified,
  formatRub,
} from "@/lib/formatters";
import { cn } from "@/lib/utils";

interface PublishedShowcaseMonitorProps {
  selectionId: number | null;
  magicToken: string;
  publishedSummary?: {
    totalPrice: number;
    totalEventsCount?: number;
  } | null;
  showcaseItems?: ShowcaseEventItemOut[];
  onCopyLink: (url: string) => Promise<boolean> | boolean | void;
}

function formatQuestionTime(raw: string | null | undefined): string {
  if (!raw) return "";
  const normalized =
    raw.includes(" ") && !raw.includes("T") ? raw.replace(" ", "T") : raw;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Умный компактный монитор опубликованной витрины (Вариант A):
 * - По умолчанию занимает 1 спокойную строку (~46px).
 * - При наличии неотвеченных вопросов клиента автоматически раскрывает срочную кортеновую полосу с inline-ответом.
 * - По клику «Реакции ▾» плавно раскрывает карточки реакций и историю ответов через CSS grid-template-rows.
 */
export function PublishedShowcaseMonitor({
  selectionId,
  magicToken,
  publishedSummary,
  showcaseItems,
  onCopyLink,
}: PublishedShowcaseMonitorProps) {
  const queryClient = useQueryClient();
  const { data: activity, isLoading: isActivityLoading } = useSelectionActivity(
    selectionId,
    10_000
  );
  const replyMutation = useManagerReplyMutation(selectionId ?? 0);

  const [copied, setCopied] = React.useState(false);
  const [replyDrafts, setReplyDrafts] = React.useState<Record<number, string>>(
    {}
  );
  const [sendingMessageId, setSendingMessageId] = React.useState<number | null>(
    null
  );
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    setCopied(false);
    setReplyDrafts({});
    setSendingMessageId(null);
    setIsDetailsOpen(false);
    setIsHistoryOpen(false);
  }, [magicToken, selectionId]);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const relativeUrl = `/s/${magicToken}`;

  const handleCopy = async () => {
    const ok = await onCopyLink(relativeUrl);
    if (ok === false) return;
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const reactionByItemId = React.useMemo(() => {
    const map = new Map<number, SelectionItemReactionActivity>();
    for (const r of activity?.reactions ?? []) {
      map.set(r.item_id, r);
    }
    return map;
  }, [activity?.reactions]);

  const reactionByEventId = React.useMemo(() => {
    const map = new Map<number, SelectionItemReactionActivity>();
    for (const r of activity?.reactions ?? []) {
      map.set(r.event_id, r);
    }
    return map;
  }, [activity?.reactions]);

  const handleReplySubmit = async (
    e: React.FormEvent<HTMLFormElement>,
    messageId: number
  ) => {
    e.preventDefault();
    if (!selectionId) {
      toast.error("Идентификатор подборки ещё не загружен.");
      return;
    }
    const text = (replyDrafts[messageId] || "").trim();
    if (!text) {
      toast.error("Введите текст ответа для клиента.");
      return;
    }

    setSendingMessageId(messageId);
    try {
      const res = await replyMutation.mutateAsync({
        message_id: messageId,
        reply_text: text,
      });

      queryClient.setQueryData<SelectionActivityOut>(
        queryKeys.selectionActivity(selectionId),
        (prev) => {
          if (!prev) return prev;
          const answeredQ = prev.pending_questions.find(
            (q) => q.message_id === messageId
          );
          const nowIso = new Date().toISOString();
          const newReply = {
            reply_message_id: res.reply_message_id,
            reply_text: text,
            created_at: nowIso,
          };
          const nextResolved = answeredQ
            ? [
                {
                  message_id: answeredQ.message_id,
                  event_id: answeredQ.event_id,
                  event_title: answeredQ.event_title,
                  question_text: answeredQ.question_text,
                  question_created_at: answeredQ.created_at,
                  replies: [newReply],
                  latest_reply_text: text,
                  replied_at: nowIso,
                },
                ...prev.resolved_questions.filter(
                  (r) => r.message_id !== answeredQ.message_id
                ),
              ]
            : prev.resolved_questions;

          return {
            ...prev,
            pending_questions: prev.pending_questions.filter(
              (q) => q.message_id !== messageId
            ),
            resolved_questions: nextResolved,
          };
        }
      );
      queryClient.invalidateQueries({
        queryKey: queryKeys.selectionActivity(selectionId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.showcase(magicToken),
      });

      setReplyDrafts((prev) => {
        const next = { ...prev };
        delete next[messageId];
        return next;
      });
      toast.success(res.message || "Ответ отправлен в витрину клиента.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось отправить ответ клиенту."
      );
    } finally {
      setSendingMessageId((prev) => (prev === messageId ? null : prev));
    }
  };

  const hasShowcaseItems = Boolean(showcaseItems && showcaseItems.length > 0);
  const pendingQuestions = activity?.pending_questions ?? [];
  const resolvedQuestions = activity?.resolved_questions ?? [];

  if (!selectionId && !hasShowcaseItems) {
    return null;
  }
  if (isActivityLoading && !activity && !hasShowcaseItems) {
    return null;
  }

  const displayCards = hasShowcaseItems
    ? showcaseItems!.map((item) => {
        const live =
          reactionByItemId.get(item.selection_item_id) ??
          reactionByEventId.get(item.event_id);
        return {
          key: item.selection_item_id,
          title: item.canonical_title,
          role: item.participation_role,
          isOnline: item.is_online,
          city: item.city,
          startDate: item.start_date,
          endDate: item.end_date,
          price: item.price,
          reaction: live ? live.reaction : item.client_reaction,
          comment: live ? live.comment : item.client_comment,
        };
      })
    : (activity?.reactions ?? []).map((r) => ({
        key: r.item_id,
        title: r.event_title,
        role: null,
        isOnline: null,
        city: null,
        startDate: null,
        endDate: null,
        price: null,
        reaction: r.reaction,
        comment: r.comment,
      }));

  const approvedCount = displayCards.filter(
    (c) => c.reaction === "interested"
  ).length;
  const rejectedCount = displayCards.filter(
    (c) => c.reaction === "rejected"
  ).length;

  const totalEventsCount = hasShowcaseItems
    ? showcaseItems!.length
    : (publishedSummary?.totalEventsCount ?? displayCards.length);
  const totalPrice = publishedSummary?.totalPrice ?? null;

  return (
    <section className="ex-sheet overflow-hidden">
      {/* Компактная строка статуса (~46px) */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <span
            className="inline-flex items-center gap-2 font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            <StatusDot tone="success" />
            <span>Витрина опубликована</span>
          </span>

          <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
            {totalEventsCount > 0 ? `${totalEventsCount} площ.` : "Активна"}
            {totalPrice !== null ? ` · ${formatRub(totalPrice)}` : ""}
          </span>

          <span
            aria-hidden="true"
            className="hidden sm:inline-block h-3.5 w-px"
            style={{ backgroundColor: "var(--border-control)" }}
          />

          <span
            className="inline-flex items-center gap-1.5 tabular-nums"
            style={{ color: "var(--ink-secondary)" }}
          >
            <StatusDot tone="success" size="sm" />
            <span>
              В плане:{" "}
              <strong style={{ color: "var(--ink-primary)" }}>
                {approvedCount}
              </strong>
            </span>
          </span>

          {rejectedCount > 0 && (
            <span
              className="inline-flex items-center gap-1.5 tabular-nums"
              style={{ color: "var(--ink-secondary)" }}
            >
              <StatusDot tone="danger" size="sm" />
              <span>
                Замена:{" "}
                <strong style={{ color: "var(--ink-primary)" }}>
                  {rejectedCount}
                </strong>
              </span>
            </span>
          )}

          {pendingQuestions.length > 0 ? (
            <span
              className="inline-flex items-center gap-1.5 font-semibold tabular-nums"
              style={{ color: "var(--accent)" }}
            >
              <StatusDot tone="accent" size="sm" pulse />
              <span>
                {pendingQuestions.length === 1
                  ? "Вопрос: 1"
                  : `Вопросы: ${pendingQuestions.length}`}
              </span>
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5"
              style={{ color: "var(--ink-muted)" }}
            >
              <StatusDot tone="neutral" size="sm" />
              <span>Вопросов нет</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="ex-btn-ghost ex-focus-ring inline-flex h-7 min-w-[116px] items-center justify-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
          >
            {copied ? (
              <>
                <Check
                  className="h-3.5 w-3.5"
                  style={{ color: "var(--dot-success)" }}
                  strokeWidth={2.25}
                />
                <span>Скопировано</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" strokeWidth={1.75} />
                <span>Скопировать</span>
              </>
            )}
          </button>

          <a
            href={relativeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ex-btn-ghost ex-focus-ring inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium"
          >
            <span>Витрина</span>
            <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
          </a>

          {(displayCards.length > 0 || resolvedQuestions.length > 0) && (
            <button
              type="button"
              onClick={() => setIsDetailsOpen((prev) => !prev)}
              aria-expanded={isDetailsOpen}
              className="ex-control ex-focus-ring inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
            >
              <span>Реакции</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-200",
                  isDetailsOpen && "rotate-180"
                )}
                style={{ color: "var(--ink-muted)" }}
                strokeWidth={1.85}
              />
            </button>
          )}
        </div>
      </div>

      {/* Срочные неотвеченные вопросы клиента — автоматически раскрыты без лишних кликов */}
      <div className="ex-acc" data-open={pendingQuestions.length > 0}>
        <div className="ex-acc-inner">
          {pendingQuestions.length > 0 && (
            <div
              className="divide-y border-t"
              style={{
                borderColor: "var(--border-hairline)",
                backgroundColor: "var(--accent-soft)",
              }}
            >
              {pendingQuestions.map((q) => {
                const draftValue = replyDrafts[q.message_id] ?? "";
                const isSending = sendingMessageId === q.message_id;
                const formattedTime = formatQuestionTime(q.created_at);

                return (
                  <form
                    key={q.message_id}
                    onSubmit={(e) => handleReplySubmit(e, q.message_id)}
                    className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <div
                      className="min-w-0 flex-1 border-l-2 pl-3"
                      style={{ borderColor: "var(--accent)" }}
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span
                          className="inline-flex items-center gap-1.5 font-semibold"
                          style={{ color: "var(--accent)" }}
                        >
                          <StatusDot tone="accent" pulse />
                          <span>Новый вопрос клиента</span>
                        </span>
                        <span style={{ color: "var(--ink-muted)" }}>
                          · {q.event_title || "Подборка"}
                          {formattedTime ? ` · ${formattedTime}` : ""}
                        </span>
                      </div>
                      <p
                        className="mt-1 text-xs font-medium leading-relaxed"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        «{q.question_text}»
                      </p>
                    </div>

                    <div className="flex shrink-0 gap-2 lg:w-[400px]">
                      <input
                        id={`monitor-reply-${q.message_id}`}
                        name={`reply_${q.message_id}`}
                        type="text"
                        aria-label={`Ответ клиенту по вопросу: ${q.event_title || "подборка"}`}
                        value={draftValue}
                        disabled={isSending}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({
                            ...prev,
                            [q.message_id]: e.target.value,
                          }))
                        }
                        placeholder="Ответ сразу появится в витрине клиента…"
                        className="ex-input h-8 flex-1 px-3 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={isSending || draftValue.trim().length === 0}
                        className="ex-btn-cta ex-focus-ring inline-flex h-8 shrink-0 items-center justify-center gap-1.5 px-3.5 text-xs font-semibold cursor-pointer disabled:opacity-45"
                      >
                        {isSending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <span>Ответить</span>
                        )}
                      </button>
                    </div>
                  </form>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Раскрываемая панель реакций и истории ответов */}
      <div className="ex-acc" data-open={isDetailsOpen}>
        <div className="ex-acc-inner">
          <div
            className="border-t p-4 space-y-3.5 text-xs"
            style={{
              borderColor: "var(--border-hairline)",
              backgroundColor: "var(--bg-hover)",
            }}
          >
            {displayCards.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {displayCards.map((item) => {
                  const isInterested = item.reaction === "interested";
                  const isRejected = item.reaction === "rejected";
                  const parsedComment = parseClientComment(item.comment);
                  const hasCommentContent =
                    Boolean(parsedComment.freeNote) ||
                    parsedComment.parsedServices.length > 0;

                  return (
                    <div
                      key={item.key}
                      className="ex-sheet p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: "var(--ink-muted)" }}>
                            {item.role
                              ? ROLE_BADGE_LABELS[item.role]
                              : "Площадка"}
                          </span>

                          {isInterested ? (
                            <span
                              className="inline-flex items-center gap-1.5 font-medium"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              <StatusDot tone="success" size="sm" />
                              <span>В плане</span>
                            </span>
                          ) : isRejected ? (
                            <span
                              className="inline-flex items-center gap-1.5 font-medium"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              <StatusDot tone="danger" size="sm" />
                              <span>Замена</span>
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1.5"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <StatusDot tone="neutral" size="sm" />
                              <span>Ожидает</span>
                            </span>
                          )}
                        </div>

                        <h4
                          className="mt-1.5 font-semibold leading-snug"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {item.title}
                        </h4>

                        {item.startDate && item.endDate && (
                          <p
                            className="mt-0.5 tabular-nums"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            {formatEventDateUnified(
                              item.startDate,
                              item.endDate
                            )}
                            {" · "}
                            {item.isOnline ? "Онлайн" : item.city || "Россия"}
                            {item.price !== null
                              ? ` · ${formatRub(item.price)}`
                              : ""}
                          </p>
                        )}
                      </div>

                      {hasCommentContent && (
                        <div
                          className="border-t pt-2 space-y-1.5"
                          style={{ borderColor: "var(--border-hairline)" }}
                        >
                          {parsedComment.freeNote && (
                            <p
                              className="leading-relaxed whitespace-pre-line"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              «{parsedComment.freeNote}»
                            </p>
                          )}
                          {parsedComment.parsedServices.length > 0 && (
                            <div
                              className="text-xs"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              <span
                                className="font-medium"
                                style={{ color: "var(--dot-success)" }}
                              >
                                Сопровождение:{" "}
                              </span>
                              <span>
                                {parsedComment.parsedServices.join(" · ")}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {resolvedQuestions.length > 0 && (
              <div
                className="border-t pt-3"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setIsHistoryOpen((prev) => !prev)}
                  aria-expanded={isHistoryOpen}
                  className="ex-action-soft flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <StatusDot tone="success" size="sm" />
                    <span>
                      История ответов куратора ({resolvedQuestions.length})
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-200",
                      isHistoryOpen && "rotate-180"
                    )}
                    style={{ color: "var(--ink-muted)" }}
                  />
                </button>

                <div className="ex-acc" data-open={isHistoryOpen}>
                  <div className="ex-acc-inner">
                    <div className="mt-2 space-y-2">
                      {resolvedQuestions.map((resolved) => {
                        const qTime = formatQuestionTime(
                          resolved.question_created_at
                        );
                        const replies =
                          resolved.replies.length > 0
                            ? resolved.replies
                            : [
                                {
                                  reply_message_id: resolved.message_id,
                                  reply_text: resolved.latest_reply_text,
                                  created_at: resolved.replied_at,
                                },
                              ];

                        return (
                          <div
                            key={resolved.message_id}
                            className="ex-sheet p-3 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className="font-semibold"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {resolved.event_title || "Вопрос по подборке"}
                              </span>
                              {qTime && (
                                <span
                                  className="tabular-nums"
                                  style={{ color: "var(--ink-muted)" }}
                                >
                                  {qTime}
                                </span>
                              )}
                            </div>

                            <p style={{ color: "var(--ink-secondary)" }}>
                              {resolved.question_text}
                            </p>

                            <div className="space-y-1.5">
                              {replies.map((reply) => {
                                const rTime = formatQuestionTime(
                                  reply.created_at
                                );
                                return (
                                  <div
                                    key={reply.reply_message_id}
                                    className="border-l-2 pl-3 py-0.5 space-y-0.5"
                                    style={{
                                      borderColor: "var(--dot-success)",
                                    }}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span
                                        className="font-medium"
                                        style={{ color: "var(--ink-muted)" }}
                                      >
                                        Ответ куратора
                                      </span>
                                      {rTime && (
                                        <span
                                          className="tabular-nums"
                                          style={{ color: "var(--ink-muted)" }}
                                        >
                                          {rTime}
                                        </span>
                                      )}
                                    </div>
                                    <p
                                      className="whitespace-pre-line leading-relaxed"
                                      style={{ color: "var(--ink-primary)" }}
                                    >
                                      {reply.reply_text}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
