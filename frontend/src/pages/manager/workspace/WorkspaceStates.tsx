import { Compass, Plus, Users } from "lucide-react";

export function WorkspaceLoadingState() {
  return (
    <div
      className="ex-sheet flex h-56 flex-col items-center justify-center gap-3 p-6 text-xs"
      style={{ color: "var(--ink-muted)" }}
    >
      <div
        className="h-6 w-6 rounded-full border-2 animate-spin"
        style={{
          borderColor: "var(--border-control)",
          borderTopColor: "var(--accent)",
        }}
      />
      <span>Загрузка рабочего пространства менеджера…</span>
    </div>
  );
}

interface WorkspaceEmptyClientStateProps {
  hasClients?: boolean;
  onOpenClientsDropdown: () => void;
  onCreateClient?: () => void;
}

export function WorkspaceEmptyClientState({
  hasClients = true,
  onOpenClientsDropdown,
  onCreateClient,
}: WorkspaceEmptyClientStateProps) {
  return (
    <div className="ex-sheet flex h-60 flex-col items-center justify-center gap-3 p-6 text-center">
      <Users
        className="h-7 w-7"
        style={{ color: "var(--ink-muted)" }}
        strokeWidth={1.5}
      />
      <p
        className="text-sm font-semibold"
        style={{ color: "var(--ink-primary)" }}
      >
        {hasClients
          ? "Клиент не выбран"
          : "В портфеле пока нет активных клиентов"}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {hasClients && (
          <button
            type="button"
            onClick={onOpenClientsDropdown}
            className="ex-control ex-focus-ring inline-flex h-9 items-center gap-2 px-4 text-xs font-medium cursor-pointer"
          >
            <span>Выбрать компанию из списка</span>
          </button>
        )}
        {onCreateClient && (
          <button
            type="button"
            onClick={onCreateClient}
            className="ex-btn-cta ex-focus-ring inline-flex h-9 items-center gap-1.5 px-4 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Новый клиент</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function BundleOnboardingEmptyState() {
  return (
    <div className="ex-sheet p-8 text-center">
      <Compass
        className="mx-auto h-7 w-7"
        style={{ color: "var(--ink-muted)" }}
        strokeWidth={1.5}
      />
      <h3
        className="mt-3 text-sm font-semibold"
        style={{ color: "var(--ink-primary)" }}
      >
        Пакет ещё не сформирован
      </h3>
      <p
        className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed"
        style={{ color: "var(--ink-muted)" }}
      >
        Задайте параметры выше или вставьте конспект встречи во вкладке «Из
        брифа» и нажмите «Подобрать пакет».
      </p>
    </div>
  );
}

export function PitchWaitingEmptyState() {
  return (
    <div className="ex-sheet p-5">
      <h3
        className="text-sm font-semibold"
        style={{ color: "var(--ink-primary)" }}
      >
        Сводка и обращение к клиенту
      </h3>
      <p
        className="mt-1.5 text-xs leading-relaxed"
        style={{ color: "var(--ink-muted)" }}
      >
        Появятся здесь сразу после подбора площадок.
      </p>
    </div>
  );
}
