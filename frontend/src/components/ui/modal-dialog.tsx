import * as React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClassName?: string;
  preventClose?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  bodyClassName?: string;
  zIndexClassName?: string;
}

function ModalDialogShell({
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClassName,
  preventClose,
  children,
  footer,
  bodyClassName,
  zIndexClassName,
}: Omit<ModalDialogProps, "isOpen">) {
  const isPresent = useIsPresent();

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      className={cn(
        "fixed inset-0 flex items-center justify-center p-3 sm:p-4",
        zIndexClassName,
        !isPresent && "pointer-events-none"
      )}
    >
      {/* Плавное 60 FPS размытие заднего фона (начинается с 0.001, чтобы Chromium сразу выделил blur-слой) */}
      <motion.div
        initial={{ opacity: 0.001 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
        className="ex-scrim-modal fixed inset-0"
        onClick={() => {
          if (!preventClose && isPresent) onClose();
        }}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.975, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 6 }}
        transition={{ duration: 0.2, delay: 0.02, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative z-10 flex w-full max-h-[90vh] flex-col overflow-hidden rounded-[10px]",
          maxWidthClassName
        )}
        style={{
          backgroundColor: "var(--bg-surface)",
          color: "var(--ink-primary)",
          border: "1px solid var(--border-control)",
          boxShadow: "var(--shadow-modal)",
        }}
      >
        {/* Шапка */}
        <div
          className="ex-glass-bar relative z-20 shrink-0 flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {icon && (
              <span
                className="mt-0.5 shrink-0"
                style={{ color: "var(--accent)" }}
              >
                {icon}
              </span>
            )}
            <div className="min-w-0">
              <h2
                className="truncate text-[15px] font-semibold tracking-tight"
                style={{ color: "var(--ink-primary)" }}
              >
                {title}
              </h2>
              {subtitle && (
                <p
                  className="mt-0.5 text-xs"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={preventClose}
            onClick={onClose}
            aria-label="Закрыть окно"
            className="ex-control ex-focus-ring flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer disabled:opacity-45"
            style={{ color: "var(--ink-secondary)" }}
          >
            <X className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>

        {/* Прокручиваемое тело */}
        <div
          className={cn(
            "flex-1 overflow-y-auto p-5 scrollbar-thin ex-scroll-stable",
            bodyClassName
          )}
        >
          {children}
        </div>

        {/* Нижняя панель (опционально) */}
        {footer && (
          <div
            className="ex-glass-bar shrink-0 border-t px-5 py-3.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

/**
 * Единое модальное окно EXEDRA с плавным 60 FPS blur-размытием заднего фона
 * (фиксированный backdrop-filter: blur(8px) + GPU opacity-переход + мгновенное отключение
 * pointer-events при закрытии + блокировка скролла body).
 */
export function ModalDialog({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClassName = "max-w-2xl",
  preventClose = false,
  children,
  footer,
  bodyClassName,
  zIndexClassName = "z-[10000]",
}: ModalDialogProps) {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !preventClose && !event.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose, preventClose]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <ModalDialogShell
          key="ex-modal-dialog"
          onClose={onClose}
          title={title}
          subtitle={subtitle}
          icon={icon}
          maxWidthClassName={maxWidthClassName}
          preventClose={preventClose}
          footer={footer}
          bodyClassName={bodyClassName}
          zIndexClassName={zIndexClassName}
        >
          {children}
        </ModalDialogShell>
      )}
    </AnimatePresence>,
    document.body
  );
}
