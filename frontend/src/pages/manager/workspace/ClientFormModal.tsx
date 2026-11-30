import * as React from "react";
import {
  Archive,
  AlertCircle,
  Loader2,
  Check,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import {
  useCreateClientMutation,
  useUpdateClientMutation,
} from "@/api/queries";
import type { ClientSummaryOut } from "@/api/types";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { StatusDot } from "@/components/ui/status-dot";

interface ClientFormModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  client?: ClientSummaryOut | null;
  onClose: () => void;
  onCreated?: (client: ClientSummaryOut) => void;
  onUpdated?: (client: ClientSummaryOut) => void;
  onArchived?: (client: ClientSummaryOut) => void;
}

export function ClientFormModal({
  isOpen,
  mode,
  client = null,
  onClose,
  onCreated,
  onUpdated,
  onArchived,
}: ClientFormModalProps) {
  const createMutation = useCreateClientMutation();
  const updateMutation = useUpdateClientMutation();

  const [companyName, setCompanyName] = React.useState("");
  const [contactPerson, setContactPerson] = React.useState("");
  const [rawNotes, setRawNotes] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isArchiveConfirmOpen, setIsArchiveConfirmOpen] = React.useState(false);

  const isBusy = createMutation.isPending || updateMutation.isPending;

  React.useEffect(() => {
    if (!isOpen) return;
    if (mode === "edit" && client) {
      setCompanyName(client.company_name);
      setContactPerson(client.contact_person ?? "");
      setRawNotes(client.raw_manager_notes ?? "");
    } else {
      setCompanyName("");
      setContactPerson("");
      setRawNotes("");
    }
    setFormError(null);
    setIsArchiveConfirmOpen(false);
  }, [isOpen, mode, client]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = companyName.trim();
    if (!trimmedName) {
      setFormError("Укажите название компании клиента.");
      return;
    }

    const trimmedContact = contactPerson.trim();
    const trimmedNotes = rawNotes.trim();

    try {
      if (mode === "create") {
        const created = await createMutation.mutateAsync({
          company_name: trimmedName,
          contact_person: trimmedContact || null,
          raw_manager_notes: trimmedNotes,
        });
        toast.success(`Клиент «${created.company_name}» создан и выбран активным`);
        onCreated?.(created);
        onClose();
      } else if (client) {
        const updated = await updateMutation.mutateAsync({
          clientId: client.id,
          payload: {
            company_name: trimmedName,
            contact_person: trimmedContact || null,
            raw_manager_notes: trimmedNotes,
          },
        });
        toast.success(`Карточка «${updated.company_name}» обновлена`);
        onUpdated?.(updated);
        onClose();
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Не удалось сохранить карточку клиента.";
      setFormError(message);
      toast.error(message);
    }
  };

  const handleArchiveConfirm = async () => {
    if (!client || isBusy) return;
    setFormError(null);
    try {
      const archived = await updateMutation.mutateAsync({
        clientId: client.id,
        payload: { is_active: false },
      });
      toast.success(`Клиент «${archived.company_name}» перенесён в архив`);
      onArchived?.(archived);
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не удалось архивировать клиента.";
      setFormError(message);
      toast.error(message);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      preventClose={isBusy}
      maxWidthClassName="max-w-lg"
      title={
        mode === "create"
          ? "Новый клиент"
          : `Редактирование: ${client?.company_name ?? "клиент"}`
      }
      subtitle="Карточка компании и базовые вводные"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs" noValidate>
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[6px] border px-3 py-2"
            style={{
              borderColor: "var(--dot-danger)",
              backgroundColor: "var(--bg-hover)",
              color: "var(--dot-danger)",
            }}
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="client-form-company"
            className="block font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Название компании *
          </label>
          <input
            id="client-form-company"
            name="company_name"
            type="text"
            required
            value={companyName}
            disabled={isBusy}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Название компании"
            className="ex-input h-9 w-full px-3 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="client-form-contact"
            className="block font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Контактное лицо (опционально)
          </label>
          <input
            id="client-form-contact"
            name="contact_person"
            type="text"
            value={contactPerson}
            disabled={isBusy}
            onChange={(e) => setContactPerson(e.target.value)}
            placeholder="Имя и должность контакта"
            className="ex-input h-9 w-full px-3 text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="client-form-notes"
            className="block font-medium"
            style={{ color: "var(--ink-secondary)" }}
          >
            Заметки по клиенту (опционально)
          </label>
          <textarea
            id="client-form-notes"
            name="raw_manager_notes"
            rows={3}
            value={rawNotes}
            disabled={isBusy}
            onChange={(e) => setRawNotes(e.target.value)}
            placeholder="Задачи участия, города, бюджет, желаемые роли…"
            className="ex-input w-full p-2.5 text-xs leading-relaxed scrollbar-thin"
          />
        </div>

        {mode === "edit" && client && isArchiveConfirmOpen && (
          <div
            className="rounded-[8px] border p-3.5 space-y-2.5"
            style={{
              backgroundColor: "var(--accent-soft)",
              borderColor: "var(--border-control)",
            }}
          >
            <div className="flex items-start gap-2">
              <StatusDot tone="warning" className="mt-1.5" />
              <p
                className="leading-relaxed"
                style={{ color: "var(--ink-secondary)" }}
              >
                Перенести клиента{" "}
                <strong style={{ color: "var(--ink-primary)" }}>
                  «{client.company_name}»
                </strong>{" "}
                в архив? История подборок и опубликованные витрины сохранятся в
                базе.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setIsArchiveConfirmOpen(false)}
                className="ex-control h-7 px-2.5 text-xs font-medium cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleArchiveConfirm}
                className="ex-focus-ring inline-flex h-7 items-center gap-1.5 rounded-[6px] px-3 text-xs font-semibold text-white cursor-pointer disabled:opacity-45"
                style={{ backgroundColor: "var(--dot-danger)" }}
              >
                {updateMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                <span>Подтвердить архивацию</span>
              </button>
            </div>
          </div>
        )}

        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3.5"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            {mode === "edit" && client && !isArchiveConfirmOpen && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setIsArchiveConfirmOpen(true)}
                className="ex-btn-ghost inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
                style={{ color: "var(--dot-danger)" }}
              >
                <Archive className="h-3.5 w-3.5" />
                <span>В архив</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="ex-control h-8 px-3 text-xs font-medium cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isBusy || companyName.trim().length === 0}
              className="ex-btn-cta ex-focus-ring inline-flex h-8 items-center gap-1.5 px-4 text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Сохранение…</span>
                </>
              ) : mode === "create" ? (
                <>
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Создать клиента</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Сохранить</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
