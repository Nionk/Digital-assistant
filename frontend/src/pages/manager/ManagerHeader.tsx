import * as React from "react";
import { Layers, Database } from "lucide-react";
import { useAuthStore, parseManagerDisplayInfo } from "@/store/useAuthStore";
import {
  useManagerStore,
  type ManagerWorkspaceMode,
} from "@/store/useManagerStore";
import { ProducerProfileModal } from "@/components/ui/producer-profile-modal";
import logoImage from "@/assets/images/logo.png";
import { cn } from "@/lib/utils";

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

  return (
    <header className="sticky top-0 z-30 flex flex-wrap md:flex-nowrap min-h-[67px] md:h-[67px] shrink-0 items-center justify-between gap-x-2 gap-y-2 border-b border-[#1A2026] bg-[#0E1215] px-3 py-2 md:py-0 sm:px-6 shadow-sm">
      {/* Деликатная бронзово-золотая нить переплёта, отделяющая хедер от контента */}
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#7C5A20]/35 to-transparent" />

      <div className="order-1 flex items-center shrink-0">
        <button
          type="button"
          onClick={() => onModeChange("matching")}
          className="flex items-center transition-opacity hover:opacity-90 focus:outline-none cursor-pointer"
          title="Подбор клиентам"
        >
          <img
            src={logoImage}
            alt="EXEDRA"
            className="h-7 sm:h-[34px] w-auto object-contain shrink-0"
          />
        </button>
      </div>

      <nav className="order-3 w-full md:order-2 md:w-auto lg:absolute lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2 flex items-center justify-center rounded-[8px] border border-[#232931] bg-[#12161A]/90 p-1 gap-1 shadow-inner z-10">
        {/* Вкладка: Подбор клиентам */}
        <button
          type="button"
          onClick={() => onModeChange("matching")}
          className={cn(
            "group relative flex flex-1 md:flex-initial items-center justify-center gap-2 rounded-[6px] px-3 sm:px-3.5 py-1.5 text-xs font-medium whitespace-nowrap select-none cursor-pointer transition-colors duration-150 outline-none",
            workspaceMode === "matching"
              ? "bg-[#1A2128] text-white shadow-sm"
              : "bg-transparent text-[#8E95A0] hover:bg-[#1A2128]/70 hover:text-white"
          )}
        >
          <Layers
            className={cn(
              "h-3.5 w-3.5 shrink-0 transition-colors duration-150",
              workspaceMode === "matching"
                ? "text-[#E5C378]"
                : "text-[#8E95A0] group-hover:text-[#E5C378]"
            )}
            strokeWidth={1.75}
          />
          <span className="transition-colors duration-150">
            Подбор клиентам
          </span>

          {/* Золотая светящаяся линия подчеркивания: плавно расходится от центра к краям */}
          <span
            className={cn(
              "absolute bottom-0 left-0 right-0 h-[2.5px] rounded-b-[6px] bg-gradient-to-r from-[#D4AF37] via-[#E5C378] to-[#D4AF37] shadow-[0_0_10px_rgba(229,195,120,0.75)]",
              "transform origin-center transition-all duration-300 ease-out",
              workspaceMode === "matching"
                ? "scale-x-100 opacity-100"
                : "scale-x-0 opacity-0 pointer-events-none"
            )}
          />
        </button>

        {/* Вкладка: База площадок */}
        <button
          type="button"
          onClick={() => onModeChange("catalog")}
          className={cn(
            "group relative flex flex-1 md:flex-initial items-center justify-center gap-2 rounded-[6px] px-3 sm:px-3.5 py-1.5 text-xs font-medium whitespace-nowrap select-none cursor-pointer transition-colors duration-150 outline-none",
            workspaceMode === "catalog"
              ? "bg-[#1A2128] text-white shadow-sm"
              : "bg-transparent text-[#8E95A0] hover:bg-[#1A2128]/70 hover:text-white"
          )}
        >
          <Database
            className={cn(
              "h-3.5 w-3.5 shrink-0 transition-colors duration-150",
              workspaceMode === "catalog"
                ? "text-[#E5C378]"
                : "text-[#8E95A0] group-hover:text-[#E5C378]"
            )}
            strokeWidth={1.75}
          />
          <span className="transition-colors duration-150">
            База площадок
          </span>

          {/* Золотая светящаяся линия подчеркивания: плавно расходится от центра к краям */}
          <span
            className={cn(
              "absolute bottom-0 left-0 right-0 h-[2.5px] rounded-b-[6px] bg-gradient-to-r from-[#D4AF37] via-[#E5C378] to-[#D4AF37] shadow-[0_0_10px_rgba(229,195,120,0.75)]",
              "transform origin-center transition-all duration-300 ease-out",
              workspaceMode === "catalog"
                ? "scale-x-100 opacity-100"
                : "scale-x-0 opacity-0 pointer-events-none"
            )}
          />
        </button>
      </nav>

      <div className="order-2 md:order-3 flex items-center gap-2 sm:gap-2.5 ml-auto md:ml-0">
        {/* Профиль авторизованного куратора */}
        <button
          type="button"
          onClick={() => setProducerModalOpen(true)}
          className="group flex items-center gap-2.5 rounded-[8px] p-1 transition-opacity hover:opacity-90 focus:outline-none"
          title="Профиль куратора и выход из аккаунта"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#7C5A20]/60 bg-[#161B21] text-[11px] font-bold text-white tabular-nums shadow-sm group-hover:border-[#E5C378] group-hover:text-[#E5C378] transition-colors">
            {currentProducer.initials}
          </div>
          <div className="hidden sm:block text-left">
            <span className="block text-xs font-semibold leading-tight text-white group-hover:text-[#E5C378] transition-colors">
              {currentProducer.displayName}
            </span>
            <span className="block font-serif italic text-[11px] text-[#8E95A0] leading-tight group-hover:text-[#E5C378]/80 transition-colors">
              {currentProducer.roleLabel}
            </span>
          </div>
        </button>
      </div>

      {/* Модальное окно терминала продюсера */}
      <ProducerProfileModal
        isOpen={isProducerModalOpen}
        onClose={() => setProducerModalOpen(false)}
      />
    </header>
  );
}
