import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

const MONTHS_NOMINATIVE = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
] as const;

const WEEKDAYS_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RU_DATE_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;

function isValidCalendarParts(
  year: number,
  month: number,
  day: number
): boolean {
  if (
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const probe = new Date(year, month - 1, day);
  return (
    probe.getFullYear() === year &&
    probe.getMonth() === month - 1 &&
    probe.getDate() === day
  );
}

function toIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIsoParts(
  iso: string
): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarParts(year, month, day)) return null;
  return { year, month, day };
}

function formatIsoToRu(iso: string): string {
  const parts = parseIsoParts(iso);
  if (!parts) return "";
  return `${String(parts.day).padStart(2, "0")}.${String(parts.month).padStart(2, "0")}.${String(parts.year).padStart(4, "0")}`;
}

function parseRuToIso(ruText: string): string | null {
  const match = RU_DATE_RE.exec(ruText.trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (!isValidCalendarParts(year, month, day)) return null;
  return toIsoDate(year, month, day);
}

function formatDigitsForward(digits: string): string {
  const clean = digits.slice(0, 8);
  if (clean.length <= 2) return clean.length === 2 ? `${clean}.` : clean;
  if (clean.length <= 4) {
    const base = `${clean.slice(0, 2)}.${clean.slice(2)}`;
    return clean.length === 4 ? `${base}.` : base;
  }
  return `${clean.slice(0, 2)}.${clean.slice(2, 4)}.${clean.slice(4)}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

interface CalendarDayCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildCalendarGrid(
  viewYear: number,
  viewMonth: number
): CalendarDayCell[] {
  const firstDayOfMonth = new Date(viewYear, viewMonth - 1, 1);
  const leadingEmpty = (firstDayOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(viewYear, viewMonth - 1, 1 - leadingEmpty);

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    const y = cellDate.getFullYear();
    const m = cellDate.getMonth() + 1;
    const d = cellDate.getDate();
    cells.push({
      iso: toIsoDate(y, m, d),
      day: d,
      inCurrentMonth: y === viewYear && m === viewMonth,
    });
  }
  return cells;
}

export interface DateInputProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  name?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  align?: "start" | "center" | "end";
}

/**
 * Переиспользуемый date-input + стеклянный календарный popover в формате ДД.ММ.ГГГГ
 * (адаптивный Light + Dark «Травертин и Кортен»).
 */
export function DateInput({
  value,
  onChange,
  id,
  name,
  ariaLabel,
  ariaInvalid = false,
  placeholder = "ДД.ММ.ГГГГ",
  disabled = false,
  className,
  inputClassName,
  align = "start",
}: DateInputProps) {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState(() => formatIsoToRu(value));

  const todayIso = React.useMemo(() => getTodayIso(), []);
  const initialParts = parseIsoParts(value) ?? parseIsoParts(todayIso)!;
  const [viewYear, setViewYear] = React.useState(initialParts.year);
  const [viewMonth, setViewMonth] = React.useState(initialParts.month);

  React.useEffect(() => {
    setText(formatIsoToRu(value));
    const parts = parseIsoParts(value);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
  }, [value]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled) return;
    if (nextOpen) {
      const parts = parseIsoParts(value) ?? parseIsoParts(todayIso)!;
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
    setOpen(nextOpen);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (raw.trim() === "") {
      setText("");
      if (value !== "") onChange("");
      return;
    }

    const isDeleting = raw.length < text.length;
    const nextText = isDeleting
      ? raw.replace(/[^\d.]/g, "").slice(0, 10)
      : formatDigitsForward(raw.replace(/\D/g, ""));

    setText(nextText);

    const parsedIso = parseRuToIso(nextText);
    if (parsedIso) {
      const parts = parseIsoParts(parsedIso);
      if (parts) {
        setViewYear(parts.year);
        setViewMonth(parts.month);
      }
      if (parsedIso !== value) {
        onChange(parsedIso);
      }
    }
  };

  const handleInputBlur = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      if (value !== "") onChange("");
      setText("");
      return;
    }
    const parsedIso = parseRuToIso(trimmed);
    if (parsedIso) {
      setText(formatIsoToRu(parsedIso));
      if (parsedIso !== value) onChange(parsedIso);
    } else {
      setText(formatIsoToRu(value));
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setText("");
    if (value !== "") onChange("");
  };

  const handleSelectDay = (iso: string) => {
    setText(formatIsoToRu(iso));
    onChange(iso);
    setOpen(false);
  };

  const shiftMonth = (delta: number) => {
    const shifted = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(shifted.getFullYear());
    setViewMonth(shifted.getMonth() + 1);
  };

  const calendarCells = React.useMemo(
    () => buildCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const hasContent = text.length > 0 || value.length > 0;

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <div className={cn("relative flex items-center", className)}>
        <input
          id={id}
          name={name}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          value={text}
          onChange={handleInputChange}
          onBlur={handleInputBlur}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && (e.altKey || !open)) {
              e.preventDefault();
              handleOpenChange(true);
            }
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={ariaInvalid}
          maxLength={10}
          className={cn(
            "ex-input h-8 w-[126px] pl-2.5 text-xs tabular-nums disabled:cursor-not-allowed disabled:opacity-45",
            hasContent ? "pr-12" : "pr-8",
            inputClassName
          )}
          style={
            ariaInvalid ? { borderColor: "var(--dot-danger)" } : undefined
          }
        />

        {hasContent && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Очистить дату"
            title="Очистить дату"
            className="absolute right-6 flex h-4 w-4 items-center justify-center rounded transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="h-3 w-3" strokeWidth={2} />
          </button>
        )}

        <Popover.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Открыть календарь"
            title="Выбрать дату в календаре"
            className="ex-focus-ring absolute right-1.5 flex h-5 w-5 items-center justify-center rounded transition-colors disabled:opacity-45 cursor-pointer"
            style={{
              color: open ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </Popover.Trigger>
      </div>

      <Popover.Portal>
        <Popover.Content
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className="ex-glass-popover z-[10050] w-[264px] p-3 outline-none"
          style={{ color: "var(--ink-primary)" }}
        >
          <div
            className="flex items-center justify-between gap-2 border-b pb-2.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Предыдущий месяц"
              className="ex-control ex-focus-ring flex h-6 w-6 items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <span className="text-xs font-semibold select-none">
              {MONTHS_NOMINATIVE[viewMonth - 1]} {viewYear}
            </span>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Следующий месяц"
              className="ex-control ex-focus-ring flex h-6 w-6 items-center justify-center cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS_SHORT.map((wd) => (
              <span
                key={wd}
                className="py-1 text-xs font-medium select-none"
                style={{ color: "var(--ink-muted)" }}
              >
                {wd}
              </span>
            ))}

            {calendarCells.map((cell) => {
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handleSelectDay(cell.iso)}
                  aria-label={formatIsoToRu(cell.iso)}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex h-7 w-full items-center justify-center rounded-[5px] text-xs tabular-nums transition-colors cursor-pointer",
                    !isSelected && "hover:bg-[var(--bg-well)]"
                  )}
                  style={
                    isSelected
                      ? {
                          backgroundColor: "var(--cta-bg)",
                          color: "var(--cta-fg)",
                          fontWeight: 600,
                        }
                      : isToday
                        ? {
                            border: "1px solid var(--accent)",
                            color: "var(--accent)",
                            fontWeight: 600,
                          }
                        : {
                            color: cell.inCurrentMonth
                              ? "var(--ink-primary)"
                              : "var(--ink-muted)",
                            opacity: cell.inCurrentMonth ? 1 : 0.45,
                          }
                  }
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div
            className="mt-2.5 flex items-center justify-between border-t pt-2"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <button
              type="button"
              onClick={() => handleSelectDay(todayIso)}
              className="ex-control px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              Сегодня
            </button>
            <button
              type="button"
              onClick={() => {
                setText("");
                if (value !== "") onChange("");
                setOpen(false);
              }}
              className="ex-btn-ghost px-2 py-1 text-xs font-medium cursor-pointer"
            >
              Очистить
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
