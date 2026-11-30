import * as React from "react";
import { Search, X, Check, ChevronDown, Plus } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface MultiSelectOption {
  value: string;
  label: string;
  count?: number;
}

export interface SearchableMultiSelectPopoverProps {
  label: string;
  placeholder?: string;
  options: MultiSelectOption[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  allowCustomCreation?: boolean;
  onCreateCustom?: (newValue: string) => void;
  align?: "left" | "right";
  className?: string;
  triggerClassName?: string;
  popoverClassName?: string;
  popoverWidthClass?: string;
  allSelectedLabel?: string;
  emptyMessage?: string;
  renderTriggerContent?: (props: {
    selectedValues: string[];
    options: MultiSelectOption[];
    isOpen: boolean;
  }) => React.ReactNode;
}

/**
 * Стеклянный поповер с живым поиском и мультивыбором («Травертин и Кортен» Light + Dark).
 */
export function SearchableMultiSelectPopover({
  label,
  placeholder = "Поиск...",
  options,
  selectedValues,
  onChange,
  allowCustomCreation = false,
  onCreateCustom,
  align = "left",
  className,
  triggerClassName,
  popoverClassName,
  popoverWidthClass = "w-72 sm:w-80",
  allSelectedLabel = "Все",
  emptyMessage = "Ничего не найдено",
  renderTriggerContent,
}: SearchableMultiSelectPopoverProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [placement, setPlacement] = React.useState<"bottom" | "top">("bottom");
  const containerRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      if (spaceBelow < 320 && spaceAbove > spaceBelow) {
        setPlacement("top");
      } else {
        setPlacement("bottom");
      }
    }
  }, [isOpen]);

  const optionMap = React.useMemo(() => {
    const map = new Map<string, MultiSelectOption>();
    for (const opt of options) {
      map.set(opt.value, opt);
    }
    return map;
  }, [options]);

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
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  React.useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 45);
      return () => clearTimeout(timer);
    }
    setSearchQuery("");
  }, [isOpen]);

  const toggleValue = (val: string) => {
    if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val));
    } else {
      onChange([...selectedValues, val]);
    }
  };

  const removeValue = (val: string) => {
    onChange(selectedValues.filter((v) => v !== val));
  };

  const clearAll = () => {
    onChange([]);
  };

  const handleCreateCustom = () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    if (onCreateCustom) {
      onCreateCustom(trimmed);
    } else if (!selectedValues.includes(trimmed)) {
      onChange([...selectedValues, trimmed]);
    }
    setSearchQuery("");
  };

  const filteredOptions = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q)
    );
  }, [options, searchQuery]);

  const canCreateNew =
    allowCustomCreation &&
    searchQuery.trim().length > 0 &&
    !options.some(
      (o) => o.label.toLowerCase() === searchQuery.trim().toLowerCase()
    ) &&
    !selectedValues.some(
      (v) => v.toLowerCase() === searchQuery.trim().toLowerCase()
    );

  const defaultTriggerText = React.useMemo(() => {
    if (selectedValues.length === 0) {
      return `${label}: ${allSelectedLabel}`;
    }
    if (selectedValues.length === 1) {
      const first = optionMap.get(selectedValues[0])?.label || selectedValues[0];
      return `${label}: ${first}`;
    }
    const first = optionMap.get(selectedValues[0])?.label || selectedValues[0];
    return `${label} (${selectedValues.length}): ${first}…`;
  }, [label, allSelectedLabel, selectedValues, optionMap]);

  return (
    <div ref={containerRef} className={cn("relative text-left", className)}>
      {renderTriggerContent ? (
        <div onClick={() => setIsOpen((prev) => !prev)}>
          {renderTriggerContent({ selectedValues, options, isOpen })}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={cn(
            "ex-control ex-focus-ring flex h-8 items-center justify-between gap-2 px-2.5 text-xs font-medium cursor-pointer",
            triggerClassName
          )}
          style={{
            borderColor:
              isOpen || selectedValues.length > 0
                ? "var(--border-strong)"
                : undefined,
          }}
        >
          <span className="truncate max-w-[190px]">{defaultTriggerText}</span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
              isOpen && "rotate-180"
            )}
            style={{ color: isOpen ? "var(--accent)" : "var(--ink-muted)" }}
            strokeWidth={1.85}
          />
        </button>
      )}

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{
              opacity: 0,
              y: placement === "top" ? 4 : -4,
              scale: 0.985,
            }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{
              opacity: 0,
              y: placement === "top" ? 3 : -3,
              scale: 0.985,
            }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "ex-glass-popover absolute z-50 flex flex-col overflow-hidden",
              placement === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5",
              align === "right" ? "right-0" : "left-0",
              popoverWidthClass,
              popoverClassName
            )}
          >
            {/* Поиск */}
            <div
              className="border-b p-2"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5"
                  style={{ color: "var(--ink-muted)" }}
                />
                <input
                  ref={searchInputRef}
                  id={`multi-select-search-${label}`}
                  name={`multi_select_search_${label}`}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && canCreateNew) {
                      e.preventDefault();
                      handleCreateCustom();
                    }
                  }}
                  placeholder={placeholder}
                  aria-label={placeholder}
                  className="ex-input h-8 w-full pl-8 pr-7 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Очистить поиск"
                    className="absolute right-2 p-0.5 cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Выбранные элементы */}
            {selectedValues.length > 0 && (
              <div
                className="border-b px-2.5 py-2"
                style={{
                  borderColor: "var(--border-hairline)",
                  backgroundColor: "var(--bg-hover)",
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span style={{ color: "var(--ink-muted)" }}>
                    Выбрано: {selectedValues.length}
                  </span>
                  <button
                    type="button"
                    onClick={clearAll}
                    className="text-xs font-medium cursor-pointer hover:underline"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Сбросить
                  </button>
                </div>
                <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto scrollbar-thin">
                  {selectedValues.map((val) => {
                    const opt = optionMap.get(val);
                    const title = opt ? opt.label : val;
                    return (
                      <span
                        key={val}
                        className="inline-flex items-center gap-1 rounded-[5px] px-2 py-0.5 text-xs font-medium"
                        style={{
                          backgroundColor: "var(--cta-bg)",
                          color: "var(--cta-fg)",
                        }}
                      >
                        <span className="max-w-[140px] truncate">{title}</span>
                        <button
                          type="button"
                          onClick={() => removeValue(val)}
                          aria-label={`Удалить ${title}`}
                          className="opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Создание произвольного значения */}
            {canCreateNew && (
              <div
                className="border-b p-1.5"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={handleCreateCustom}
                  className="ex-action-soft flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-xs cursor-pointer"
                >
                  <Plus
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: "var(--accent)" }}
                  />
                  <span className="truncate">
                    Добавить:{" "}
                    <strong className="font-semibold">
                      «{searchQuery.trim()}»
                    </strong>
                  </span>
                </button>
              </div>
            )}

            {/* Список опций */}
            <div className="max-h-56 overflow-y-auto p-1.5 scrollbar-thin space-y-0.5">
              {filteredOptions.length === 0 && !canCreateNew ? (
                <div
                  className="py-4 text-center text-xs"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {emptyMessage}
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = selectedValues.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleValue(opt.value)}
                      className="flex w-full items-center justify-between gap-2.5 rounded-[6px] px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer hover:bg-[var(--bg-well)]"
                      style={{
                        backgroundColor: isSelected
                          ? "var(--bg-well)"
                          : "transparent",
                        color: "var(--ink-primary)",
                        fontWeight: isSelected ? 600 : 400,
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
                        <span className="truncate">{opt.label}</span>
                      </span>

                      {opt.count !== undefined && (
                        <span
                          className="shrink-0 font-normal tabular-nums"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {opt.count}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div
              className="flex items-center justify-between border-t px-2.5 py-1.5 text-xs"
              style={{
                borderColor: "var(--border-hairline)",
                color: "var(--ink-muted)",
              }}
            >
              <span>Esc для закрытия</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="ex-btn-ghost px-2 py-0.5 text-xs font-medium cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                Готово
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
