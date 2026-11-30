import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useAuthStore, parseManagerDisplayInfo } from "@/store/useAuthStore";
import {
  useManagerStore,
  type ManagerWorkspaceMode,
} from "@/store/useManagerStore";
import { useThemeStore } from "@/store/useThemeStore";
import { ProducerProfileModal } from "@/components/ui/producer-profile-modal";
import { SegmentedControl } from "@/components/ui/segmented-control";
import logoImage from "@/assets/images/logo.png";

interface ManagerHeaderProps {
  workspaceMode: ManagerWorkspaceMode;
  onModeChange: (mode: ManagerWorkspaceMode) => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export function ManagerHeader({
  workspaceMode,
  onModeChange,
}: ManagerHeaderProps) {
  const user = useAuthStore((s) => s.user);
  const currentProducer = React.useMemo(
    () => parseManagerDisplayInfo(user),
    [user]
  );
  const isProducerModalOpen = useManagerStore((s) => s.isProducerModalOpen);
  const setProducerModalOpen = useManagerStore((s) => s.setProducerModalOpen);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  return (
    <header
      className="ex-glass-bar sticky top-0 z-30 shrink-0 border-b"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <div className="mx-auto flex min-h-[56px] max-w-[1400px] flex-wrap sm:flex-nowrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:py-0 sm:px-6">
        {/* Логотип EXEDRA */}
        <button
          type="button"
          onClick={() => onModeChange("matching")}
          className="ex-focus-ring order-1 flex items-center rounded-[6px] shrink-0 cursor-pointer"
          title="Подбор клиентам"
        >
          <img
            src={logoImage}
            alt="EXEDRA"
            className="ex-logo-mark h-7 w-auto object-contain"
          />
        </button>

        {/* Центральный сегмент-переключатель контуров */}
        <nav
          aria-label="Разделы кабинета"
          className="order-3 w-full sm:order-2 sm:w-auto flex justify-center"
        >
          <SegmentedControl
            value={workspaceMode}
            options={[
              { value: "matching", label: "Подбор клиентам" },
              { value: "catalog", label: "База площадок" },
            ]}
            onChange={onModeChange}
            layoutId="managerHeaderModePill"
            size="md"
            ariaLabel="Режим кабинета менеджера"
          />
        </nav>

        {/* Правая зона: тихий переключатель Light / Dark + профиль куратора */}
        <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === "light"
                ? "Включить тёмную тему"
                : "Включить светлую тему"
            }
            title={
              theme === "light" ? "Тёмная тема кабинета" : "Светлая тема кабинета"
            }
            className="ex-btn-ghost ex-focus-ring flex h-8 w-8 items-center justify-center cursor-pointer"
          >
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.85} />
            ) : (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.85} />
            )}
          </button>

          <button
            type="button"
            onClick={() => setProducerModalOpen(true)}
            className="ex-btn-ghost ex-focus-ring flex items-center gap-2 px-1.5 py-1 cursor-pointer"
            title="Профиль куратора и выход из аккаунта"
          >
            <div
              className="flex h-7 w-7 items-center justify-center rounded-[6px] text-xs font-semibold tabular-nums shrink-0"
              style={{
                backgroundColor: "var(--bg-well)",
                color: "var(--ink-primary)",
              }}
            >
              {currentProducer.initials}
            </div>
            <span
              className="hidden md:inline text-xs font-medium"
              style={{ color: "var(--ink-primary)" }}
            >
              {currentProducer.displayName}
            </span>
          </button>
        </div>
      </div>

      <ProducerProfileModal
        isOpen={isProducerModalOpen}
        onClose={() => setProducerModalOpen(false)}
      />
    </header>
  );
}
