import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Moon, Sun } from "lucide-react";
import { useManagerDashboard } from "@/api/queries";
import { parseManagerDisplayInfo, useAuthStore } from "@/store/useAuthStore";
import { useThemeStore } from "@/store/useThemeStore";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { StatusDot } from "@/components/ui/status-dot";

interface ProducerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProducerProfileModal({
  isOpen,
  onClose,
}: ProducerProfileModalProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const { data: dashboardData } = useManagerDashboard();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const profile = parseManagerDisplayInfo(user);
  const activeClientsCount = dashboardData?.clients.length ?? 0;

  const handleLogout = () => {
    onClose();
    logout();
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClassName="max-w-md"
      title="Профиль куратора"
      subtitle="Текущая сессия и настройки кабинета"
    >
      <div className="space-y-4 text-xs">
        <div
          className="flex items-center justify-between gap-3 rounded-[8px] border p-3.5"
          style={{
            backgroundColor: "var(--bg-hover)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] text-xs font-semibold tabular-nums"
              style={{
                backgroundColor: "var(--cta-bg)",
                color: "var(--cta-fg)",
              }}
            >
              {profile.initials}
            </div>
            <div className="min-w-0">
              <div
                className="truncate text-sm font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                {profile.displayName}
              </div>
              <div className="mt-0.5" style={{ color: "var(--ink-muted)" }}>
                {profile.roleLabel}
              </div>
            </div>
          </div>

          <span
            className="inline-flex shrink-0 items-center gap-1.5 font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            <StatusDot tone="success" />
            <span>Активен</span>
          </span>
        </div>

        <div
          className="divide-y rounded-[8px] border"
          style={{
            borderColor: "var(--border-hairline)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span style={{ color: "var(--ink-muted)" }}>Email</span>
            <span
              className="truncate font-medium"
              style={{ color: "var(--ink-primary)" }}
            >
              {profile.email || "—"}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span style={{ color: "var(--ink-muted)" }}>
              Компаний в портфеле
            </span>
            <span
              className="font-semibold tabular-nums"
              style={{ color: "var(--ink-primary)" }}
            >
              {activeClientsCount}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span style={{ color: "var(--ink-muted)" }}>
              Telegram-уведомления
            </span>
            <span
              className="tabular-nums"
              style={{ color: "var(--ink-secondary)" }}
            >
              {profile.telegramChatId !== null
                ? `ID ${profile.telegramChatId}`
                : "Не привязан"}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span style={{ color: "var(--ink-muted)" }}>Тема кабинета</span>
            <button
              type="button"
              onClick={toggleTheme}
              className="ex-control inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
            >
              {theme === "light" ? (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Тёмная</span>
                </>
              ) : (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Светлая</span>
                </>
              )}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="ex-control ex-focus-ring flex h-9 w-full items-center justify-center gap-2 text-xs font-semibold cursor-pointer"
          style={{ color: "var(--dot-danger)" }}
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Выйти / Сменить аккаунт</span>
        </button>
      </div>
    </ModalDialog>
  );
}
