import * as React from "react";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface SlideOverDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerSelector?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

function SlideOverDrawerShell({
  onClose,
  title,
  subtitle,
  headerSelector,
  children,
  footer,
}: Omit<SlideOverDrawerProps, "isOpen">) {
  const isPresent = useIsPresent();

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      className={cn(
        "fixed inset-0 z-50",
        !isPresent && "pointer-events-none"
      )}
    >
      <motion.div
        initial={{ opacity: 0.001 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
        onClick={() => {
          if (isPresent) onClose();
        }}
        className="ex-scrim-drawer fixed inset-0"
      />

      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.24, delay: 0.02, ease: [0.22, 1, 0.36, 1] }}
        className="fixed inset-y-0 right-0 flex w-full max-w-[500px] flex-col border-l"
        style={{
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-primary)",
          borderColor: "var(--border-control)",
          boxShadow: "var(--shadow-drawer)",
        }}
      >
        {/* Стеклянная шапка шторки (relative z-20 чтобы выпадающий селектор всегда был поверх тела) */}
        <div
          className="ex-glass-bar relative z-20 shrink-0 border-b px-5 py-4"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {subtitle && (
                <p
                  className="text-xs font-medium"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {subtitle}
                </p>
              )}
              <AnimatePresence mode="wait" initial={false}>
                <motion.h2
                  key={title}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="mt-0.5 font-serif text-[17px] font-semibold leading-snug"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {title}
                </motion.h2>
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть панель"
              className="ex-control ex-focus-ring flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              <X className="h-4 w-4" strokeWidth={1.85} />
            </button>
          </div>

          {headerSelector && <div className="mt-3">{headerSelector}</div>}
        </div>

        {/* Прокручиваемое тело */}
        <div className="relative z-0 flex-1 overflow-y-auto p-5 scrollbar-thin ex-scroll-stable">
          {children}
        </div>

        {/* Стеклянный нижний футер */}
        {footer && (
          <div
            className="ex-glass-bar shrink-0 border-t px-5 py-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {footer}
          </div>
        )}
      </motion.aside>
    </motion.div>
  );
}

/**
 * Выдвижная панель справа (Slide-over Drawer 500px) в системе «Травертин и Кортен»
 * с плавным 60 FPS blur-scrim, мгновенным отключением pointer-events при закрытии,
 * стеклянными шапкой/футером, блокировкой скролла и Esc.
 */
export function SlideOverDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  headerSelector,
  children,
  footer,
}: SlideOverDrawerProps) {
  React.useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <SlideOverDrawerShell
          key="ex-slide-over-drawer"
          onClose={onClose}
          title={title}
          subtitle={subtitle}
          headerSelector={headerSelector}
          footer={footer}
        >
          {children}
        </SlideOverDrawerShell>
      )}
    </AnimatePresence>
  );
}
