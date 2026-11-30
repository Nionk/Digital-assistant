import * as React from "react";
import { Send, Loader2, HelpCircle } from "lucide-react";
import { AiProgressBar, AiStatusText } from "@/components/ui/ai-shimmer-bar";
import { StatusDot } from "@/components/ui/status-dot";
import type { MergedConversationResult } from "./mergeConversation";

interface ChatMessageThreadProps {
  activeEventTitle: string;
  faqQuickChips: string[];
  mergedConversation: MergedConversationResult;
  cleanManagerName: string;
  isAsking: boolean;
  onAskQuestion: (questionText: string) => void;
  onEscalateQuestion?: (exchangeId: string, questionText: string) => void;
}

/** Лента вопросов к консультанту по регламенту, быстрые подсказки и ответы куратора. */
export function ChatMessageThread({
  activeEventTitle,
  faqQuickChips,
  mergedConversation,
  cleanManagerName,
  isAsking,
  onAskQuestion,
  onEscalateQuestion,
}: ChatMessageThreadProps) {
  const feedEndRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mergedConversation.items.length, isAsking]);

  return (
    <div className="space-y-4">
      {faqQuickChips.length > 0 && (
        <section className="space-y-2">
          <div>
            <div
              className="text-xs font-medium"
              style={{ color: "var(--ink-muted)" }}
            >
              Частые вопросы по регламенту
            </div>
          </div>

          <div className="space-y-1.5">
            {faqQuickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isAsking}
                onClick={() => onAskQuestion(chip)}
                className="ex-action-soft ex-focus-ring flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs font-medium cursor-pointer disabled:opacity-45"
              >
                <span className="leading-snug">{chip}</span>
                <span className="ex-arrow shrink-0 font-semibold">→</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        {mergedConversation.items.length === 0 &&
        mergedConversation.orphanManagerReplies.length === 0 ? (
          <div
            className="rounded-[10px] border border-dashed p-5 text-center"
            style={{
              borderColor: "var(--border-control)",
              backgroundColor: "var(--bg-hover)",
            }}
          >
            <HelpCircle
              className="mx-auto h-5 w-5"
              style={{ color: "var(--ink-muted)" }}
              strokeWidth={1.6}
            />
            <p
              className="mt-2 text-xs leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              Выберите вопрос выше или напишите свой в поле внизу — приведём
              точные условия из регламента{" "}
              <strong
                className="font-medium"
                style={{ color: "var(--ink-primary)" }}
              >
                «{activeEventTitle}»
              </strong>
              .
            </p>
          </div>
        ) : (
          <>
            {mergedConversation.items.map((ex) => {
              const hasManagerReply = ex.managerReplies.length > 0;
              const showEscalateButton =
                !ex.isLoading &&
                !ex.error &&
                !hasManagerReply &&
                !ex.isEscalated &&
                (!ex.isAnswerFound || ex.needsManagerAttention) &&
                Boolean(onEscalateQuestion);

              return (
                <div
                  key={ex.key}
                  className="rounded-[10px] border p-4 space-y-3"
                  style={{
                    backgroundColor: "var(--bg-hover)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  {/* Вопрос клиента */}
                  <div
                    className="flex items-start justify-between gap-2.5 border-b pb-2.5"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <p
                      className="text-xs font-semibold leading-snug"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {ex.questionText}
                    </p>
                    <div className="flex items-center gap-2 shrink-0">
                      {hasManagerReply && (
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-medium"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          <StatusDot tone="success" size="sm" />
                          <span>Куратор</span>
                        </span>
                      )}
                      {ex.createdAtLabel && (
                        <span
                          className="text-xs tabular-nums"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {ex.createdAtLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Состояние загрузки */}
                  {ex.isLoading && (
                    <div
                      className="space-y-2 rounded-[6px] border px-3 py-2.5"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <AiStatusText
                        active={true}
                        steps={[
                          "Изучаем официальный регламент площадки…",
                          "Проверяем тарифы, сроки и условия участия…",
                          "Формируем ответ по документации…",
                        ]}
                        intervalMs={2200}
                      />
                      <AiProgressBar active={true} size="thin" />
                    </div>
                  )}

                  {/* Ошибка */}
                  {ex.error && (
                    <p
                      className="text-xs font-medium"
                      style={{ color: "var(--dot-danger)" }}
                    >
                      {ex.error}
                    </p>
                  )}

                  {/* Ответы */}
                  {!ex.isLoading && (
                    <div className="space-y-3">
                      {ex.answerText && (
                        <p
                          className="text-xs leading-relaxed"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {ex.answerText}
                        </p>
                      )}

                      {ex.managerReplies.map((reply) => (
                        <div
                          key={reply.id}
                          className="rounded-[8px] border p-3.5 space-y-1.5"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-control)",
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span
                              className="inline-flex items-center gap-1.5 font-semibold"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              <StatusDot tone="success" />
                              <span>Куратор: {cleanManagerName}</span>
                            </span>
                            {reply.createdAtLabel && (
                              <span
                                className="tabular-nums"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                {reply.createdAtLabel}
                              </span>
                            )}
                          </div>
                          <p
                            className="whitespace-pre-line text-xs leading-relaxed"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {reply.text}
                          </p>
                        </div>
                      ))}

                      {showEscalateButton && onEscalateQuestion && (
                        <div
                          className="rounded-[8px] border p-3.5 space-y-2.5"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-control)",
                          }}
                        >
                          <p
                            className="text-xs leading-relaxed"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            Хотите, чтобы ваш куратор{" "}
                            <strong
                              className="font-semibold"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              {cleanManagerName}
                            </strong>{" "}
                            официально уточнил(а) этот вопрос у оргкомитета?
                          </p>
                          <button
                            type="button"
                            disabled={ex.isEscalating}
                            onClick={() =>
                              onEscalateQuestion(ex.exchangeId, ex.questionText)
                            }
                            className="ex-btn-cta ex-focus-ring inline-flex h-8 w-full items-center justify-center gap-1.5 px-3 text-xs font-semibold cursor-pointer disabled:opacity-45"
                          >
                            {ex.isEscalating ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" strokeWidth={2} />
                            )}
                            <span>Передать вопрос куратору</span>
                          </button>
                        </div>
                      )}

                      {!hasManagerReply && ex.isEscalated && (
                        <div
                          className="flex items-start gap-2 rounded-[8px] border p-3 text-xs leading-relaxed"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderColor: "var(--border-hairline)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          <StatusDot tone="success" className="mt-1.5" />
                          <span>
                            Вопрос передан куратору (
                            <strong
                              className="font-semibold"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              {cleanManagerName}
                            </strong>
                            ). Ответ появится прямо здесь.
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {mergedConversation.orphanManagerReplies.map((reply) => (
              <div
                key={`orphan-${reply.id}`}
                className="rounded-[10px] border p-4 space-y-1.5"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-control)",
                }}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className="inline-flex items-center gap-1.5 font-semibold"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    <StatusDot tone="success" />
                    <span>Комментарий куратора ({cleanManagerName})</span>
                  </span>
                  {reply.createdAtLabel && (
                    <span
                      className="tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {reply.createdAtLabel}
                    </span>
                  )}
                </div>
                <p
                  className="whitespace-pre-line text-xs leading-relaxed"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {reply.text}
                </p>
              </div>
            ))}
          </>
        )}
        <div ref={feedEndRef} />
      </section>
    </div>
  );
}
