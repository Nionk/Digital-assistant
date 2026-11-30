import * as React from "react";
import { Check } from "lucide-react";
import { REPLACEMENT_QUICK_REASONS } from "@/lib/formatters";

interface CardReplacementPanelProps {
  replaceComment: string;
  isReacting: boolean;
  onChangeReplaceComment: (comment: string) => void;
  onSelectQuickReason: (reason: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

/** Добавляет или переключает быструю причину замены в текстовом комментарии. */
export function mergeReplaceQuickReason(
  current: string,
  reason: string
): string {
  const trimmed = current.trim();
  if (!trimmed || trimmed === "Запрошена замена площадки") {
    return reason;
  }
  const parts = trimmed
    .split(/\s*;\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const existingIdx = parts.findIndex(
    (part) => part.toLowerCase() === reason.toLowerCase()
  );
  if (existingIdx !== -1) {
    parts.splice(existingIdx, 1);
    return parts.join("; ");
  }
  if (trimmed.toLowerCase().includes(reason.toLowerCase())) {
    return current;
  }
  return `${parts.join("; ")}; ${reason}`;
}

function isQuickReasonSelected(comment: string, reason: string): boolean {
  const trimmed = comment.trim().toLowerCase();
  if (!trimmed) return false;
  return trimmed.includes(reason.trim().toLowerCase());
}

/** Раскрываемая панель пожеланий и быстрых причин замены мероприятия на карточке витрины. */
export function CardReplacementPanel({
  replaceComment,
  isReacting,
  onChangeReplaceComment,
  onSelectQuickReason,
  onSubmit,
  onClose,
}: CardReplacementPanelProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();

  const handleChipClick = (reason: string) => {
    onSelectQuickReason(reason);
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    });
  };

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
          Пожелания для замены
        </span>
        <button
          type="button"
          onClick={onClose}
          className="ex-btn-ghost ex-focus-ring px-1.5 py-0.5 text-xs cursor-pointer"
        >
          Отмена
        </button>
      </div>

      <p className="leading-snug" style={{ color: "var(--ink-muted)" }}>
        Отметьте причину или напишите пожелание куратору:
      </p>

      <div className="flex flex-wrap gap-1.5">
        {REPLACEMENT_QUICK_REASONS.map((reason) => {
          const isActive = isQuickReasonSelected(replaceComment, reason);
          return (
            <button
              key={reason}
              type="button"
              aria-pressed={isActive}
              data-active={isActive}
              disabled={isReacting}
              onClick={() => handleChipClick(reason)}
              className="ex-chip-toggle ex-focus-ring inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-left cursor-pointer disabled:opacity-45"
            >
              {isActive && <Check className="h-3 w-3 shrink-0" strokeWidth={2.25} />}
              <span>{reason}</span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!isReacting) onSubmit();
        }}
        className="flex gap-1.5"
      >
        <input
          ref={inputRef}
          id={inputId}
          name="replace_comment"
          type="text"
          value={replaceComment}
          onChange={(e) => onChangeReplaceComment(e.target.value)}
          placeholder="Другие даты, город или формат…"
          aria-label="Пожелания для замены мероприятия"
          className="ex-input h-8 flex-1 px-2.5 text-xs"
        />
        <button
          type="submit"
          disabled={isReacting}
          className="ex-btn-cta ex-focus-ring h-8 shrink-0 px-3 text-xs font-semibold cursor-pointer disabled:opacity-45"
        >
          Отправить
        </button>
      </form>
    </div>
  );
}
