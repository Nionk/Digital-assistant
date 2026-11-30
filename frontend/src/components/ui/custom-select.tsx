import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface CustomSelectOption<T extends number | string = number | string> {
  value: T;
  label: string;
  subLabel?: string;
}

interface CustomSelectProps<T extends number | string = number | string> {
  value: T;
  onChange: (val: T) => void;
  options: CustomSelectOption<T>[];
  placeholder?: string;
  prefix?: string;
  align?: "left" | "right";
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

/**
 * Единый кастомный селект EXEDRA на стеклянном поповере (--glass-popover),
 * с кортеновой галочкой ✓, табличными подписями справа и клавиатурной навигацией.
 */
export function CustomSelect<T extends number | string = number | string>({
  value,
  onChange,
  options,
  placeholder = "Выберите значение...",
  prefix,
  align = "left",
  className,
  buttonClassName,
  menuClassName,
  disabled = false,
  ariaLabel,
}: CustomSelectProps<T>) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState<number>(-1);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const optionRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const listboxId = React.useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  React.useEffect(() => {
    if (isOpen) {
      setHighlightedIndex(
        selectedIndex >= 0 ? selectedIndex : options.length > 0 ? 0 : -1
      );
    } else {
      setHighlightedIndex(-1);
    }
  }, [isOpen, selectedIndex, options.length]);

  React.useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIndex]);

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectOption = (optionValue: T) => {
    onChange(optionValue);
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  const handleButtonKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || options.length === 0) return;

    if (!isOpen) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setHighlightedIndex((prev) =>
          prev < 0 ? 0 : (prev + 1) % options.length
        );
        break;
      case "ArrowUp":
        event.preventDefault();
        setHighlightedIndex((prev) =>
          prev <= 0 ? options.length - 1 : prev - 1
        );
        break;
      case "Home":
        event.preventDefault();
        setHighlightedIndex(0);
        break;
      case "End":
        event.preventDefault();
        setHighlightedIndex(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (highlightedIndex >= 0 && options[highlightedIndex]) {
          handleSelectOption(options[highlightedIndex].value);
        }
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        break;
      case "Tab":
        setIsOpen(false);
        break;
    }
  };

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={
          isOpen && highlightedIndex >= 0
            ? `${listboxId}-opt-${highlightedIndex}`
            : undefined
        }
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleButtonKeyDown}
        className={cn(
          "ex-control ex-focus-ring flex items-center justify-between gap-2 px-2.5 py-1 text-xs font-medium tabular-nums select-none cursor-pointer",
          disabled && "cursor-not-allowed opacity-45",
          buttonClassName
        )}
        style={{
          borderColor: isOpen ? "var(--accent)" : undefined,
        }}
      >
        <span className="truncate">
          {prefix && (
            <span className="font-normal" style={{ color: "var(--ink-muted)" }}>
              {prefix}{" "}
            </span>
          )}
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
            isOpen && "rotate-180"
          )}
          style={{ color: isOpen ? "var(--accent)" : "var(--ink-muted)" }}
          strokeWidth={1.85}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={listboxId}
            role="listbox"
            aria-label={placeholder}
            initial={{ opacity: 0, y: -4, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -3, scale: 0.985 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "ex-glass-popover absolute z-50 mt-1.5 max-h-60 min-w-full overflow-y-auto p-1.5 scrollbar-thin space-y-0.5",
              align === "right" ? "right-0" : "left-0",
              menuClassName
            )}
          >
            {options.map((option, idx) => {
              const isSelected = option.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <div
                  key={String(option.value)}
                  ref={(el) => {
                    optionRefs.current[idx] = el;
                  }}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => handleSelectOption(option.value)}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-[6px] px-2.5 py-2 text-xs cursor-pointer select-none transition-colors duration-100",
                    isSelected ? "font-semibold" : "font-medium"
                  )}
                  style={{
                    backgroundColor:
                      isSelected || isHighlighted
                        ? "var(--bg-well)"
                        : "transparent",
                    color: "var(--ink-primary)",
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {isSelected && (
                        <Check
                          className="h-3.5 w-3.5"
                          style={{ color: "var(--accent)" }}
                          strokeWidth={2.25}
                        />
                      )}
                    </span>
                    <span className="truncate">{option.label}</span>
                  </span>
                  {option.subLabel && (
                    <span
                      className="shrink-0 font-normal tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {option.subLabel}
                    </span>
                  )}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
