import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import type { ShowcaseEventItemOut } from "@/api/types";
import { formatEventDateUnified } from "@/lib/formatters";
import { cn } from "@/lib/utils";

interface EventSelectorDropdownProps {
  isDrawerOpen: boolean;
  events: ShowcaseEventItemOut[];
  activeEvent: ShowcaseEventItemOut;
  onSelectEvent: (eventId: number) => void;
}

/** Стеклянный выпадающий переключатель мероприятий в шапке шторки консультанта. */
export function EventSelectorDropdown({
  isDrawerOpen,
  events,
  activeEvent,
  onSelectEvent,
}: EventSelectorDropdownProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const selectorRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        selectorRef.current &&
        !selectorRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  React.useEffect(() => {
    if (!isDrawerOpen) setIsOpen(false);
  }, [isDrawerOpen]);

  return (
    <div className="relative" ref={selectorRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="ex-control ex-focus-ring flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs cursor-pointer"
      >
        <div className="min-w-0 flex-1 truncate">
          <span style={{ color: "var(--ink-muted)" }}>Площадка: </span>
          <span
            className="font-medium"
            style={{ color: "var(--ink-primary)" }}
          >
            {activeEvent.canonical_title}
          </span>
        </div>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 transition-transform duration-200",
            isOpen && "rotate-180"
          )}
          style={{ color: "var(--ink-muted)" }}
          strokeWidth={1.85}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.985 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="ex-glass-popover absolute left-0 right-0 z-50 mt-1.5 max-h-60 overflow-y-auto p-1.5 scrollbar-thin"
          >
            {events.map((ev) => {
              const isSelected = ev.event_id === activeEvent.event_id;
              return (
                <button
                  key={ev.event_id}
                  type="button"
                  onClick={() => {
                    onSelectEvent(ev.event_id);
                    setIsOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2.5 rounded-[6px] px-2.5 py-2 text-left text-xs transition-colors cursor-pointer hover:bg-[var(--bg-well)]"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--bg-well)"
                      : "transparent",
                    color: "var(--ink-primary)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate",
                        isSelected ? "font-semibold" : "font-medium"
                      )}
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
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: "var(--accent)" }}
                      strokeWidth={2.25}
                    />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
