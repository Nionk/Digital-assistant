import * as React from "react";
import { Check, ChevronDown, Pencil, Plus, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import type { ClientSummaryOut } from "@/api/types";
import type { ClientStatusFilter } from "@/store/useManagerStore";
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import { pluralizeRu } from "@/lib/formatters";
import { cn } from "@/lib/utils";

type ClientStatus = Exclude<ClientStatusFilter, "all">;

const PAGE_SIZE = 50;

const STATUS_PRIORITY: Record<ClientStatus, number> = {
  published: 0,
  draft: 1,
  new: 2,
};

const STATUS_META: Record<
  ClientStatus,
  { label: string; tone: StatusDotTone }
> = {
  published: { label: "КП активно", tone: "success" },
  draft: { label: "Черновик", tone: "warning" },
  new: { label: "Новый", tone: "neutral" },
};

const STATUS_FILTER_OPTIONS: Array<{ id: ClientStatusFilter; label: string }> = [
  { id: "all", label: "Все" },
  { id: "published", label: "КП активно" },
  { id: "draft", label: "Черновик" },
  { id: "new", label: "Новый" },
];

export function getClientStatus(
  client: ClientSummaryOut,
  publishedClientIdSet: Set<number>,
  draftClientIdSet: Set<number>
): ClientStatus {
  if (
    publishedClientIdSet.has(client.id) ||
    client.latest_selection_status === "published"
  ) {
    return "published";
  }
  if (
    draftClientIdSet.has(client.id) ||
    client.latest_selection_status === "draft"
  ) {
    return "draft";
  }
  return "new";
}

interface ClientsSelectorDropdownProps {
  clients: ClientSummaryOut[];
  activeClient: ClientSummaryOut | null;
  selectedClientId: number | null;
  clientSearchQuery: string;
  clientStatusFilter: ClientStatusFilter;
  isOpen: boolean;
  draftClientIdSet: Set<number>;
  publishedClientIdSet: Set<number>;
  onToggleOpen: () => void;
  onClose: () => void;
  onSearchQueryChange: (query: string) => void;
  onStatusFilterChange: (filter: ClientStatusFilter) => void;
  onSelectClient: (client: ClientSummaryOut) => void;
  onCreateClient: () => void;
  onEditClient: (client: ClientSummaryOut) => void;
}

/**
 * Единая строка активного клиента (заменяет две разрозненные панели сверху):
 * селектор портфеля (стеклянный поповер с поиском и статусами) + название компании и контакт + действия.
 */
export function ClientsSelectorDropdown({
  clients,
  activeClient,
  selectedClientId,
  clientSearchQuery,
  clientStatusFilter,
  isOpen,
  draftClientIdSet,
  publishedClientIdSet,
  onToggleOpen,
  onClose,
  onSearchQueryChange,
  onStatusFilterChange,
  onSelectClient,
  onCreateClient,
  onEditClient,
}: ClientsSelectorDropdownProps) {
  const clientDropdownRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const rowRefs = React.useRef<Map<number, HTMLDivElement>>(new Map());
  const shouldScrollIntoViewRef = React.useRef(false);

  const [visibleCount, setVisibleCount] = React.useState(PAGE_SIZE);
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);

  const clientsWithStatus = React.useMemo(
    () =>
      clients.map((client, index) => ({
        client,
        index,
        status: getClientStatus(client, publishedClientIdSet, draftClientIdSet),
      })),
    [clients, publishedClientIdSet, draftClientIdSet]
  );

  const searchMatchedClients = React.useMemo(() => {
    const q = clientSearchQuery.trim().toLowerCase();
    if (!q) return clientsWithStatus;
    return clientsWithStatus.filter(
      ({ client }) =>
        client.company_name.toLowerCase().includes(q) ||
        (client.contact_person || "").toLowerCase().includes(q)
    );
  }, [clientsWithStatus, clientSearchQuery]);

  const statusCounts = React.useMemo(() => {
    const counts: Record<ClientStatusFilter, number> = {
      all: searchMatchedClients.length,
      published: 0,
      draft: 0,
      new: 0,
    };
    for (const item of searchMatchedClients) {
      counts[item.status] += 1;
    }
    return counts;
  }, [searchMatchedClients]);

  const filteredClients = React.useMemo(() => {
    const filtered =
      clientStatusFilter === "all"
        ? searchMatchedClients
        : searchMatchedClients.filter(
            (item) => item.status === clientStatusFilter
          );

    return [...filtered].sort((a, b) => {
      const aSelected = a.client.id === selectedClientId ? 0 : 1;
      const bSelected = b.client.id === selectedClientId ? 0 : 1;
      if (aSelected !== bSelected) return aSelected - bSelected;

      const priorityDiff =
        STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (priorityDiff !== 0) return priorityDiff;

      return a.index - b.index;
    });
  }, [searchMatchedClients, clientStatusFilter, selectedClientId]);

  const visibleClients = React.useMemo(
    () => filteredClients.slice(0, visibleCount),
    [filteredClients, visibleCount]
  );

  const remaining = Math.max(0, filteredClients.length - visibleClients.length);

  React.useEffect(() => {
    if (!isOpen) {
      setVisibleCount(PAGE_SIZE);
      setHighlightedIndex(-1);
      return;
    }
    setVisibleCount(PAGE_SIZE);
  }, [isOpen, clientSearchQuery, clientStatusFilter]);

  React.useEffect(() => {
    if (!isOpen) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 45);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    if (visibleClients.length === 0) {
      setHighlightedIndex(-1);
      return;
    }
    setHighlightedIndex((prev) => {
      if (prev < 0) return 0;
      if (prev >= visibleClients.length) return visibleClients.length - 1;
      return prev;
    });
  }, [isOpen, visibleClients.length]);

  React.useEffect(() => {
    if (!isOpen || !shouldScrollIntoViewRef.current) return;
    shouldScrollIntoViewRef.current = false;
    if (highlightedIndex < 0 || highlightedIndex >= visibleClients.length) {
      return;
    }
    const targetClient = visibleClients[highlightedIndex]?.client;
    if (!targetClient) return;
    rowRefs.current.get(targetClient.id)?.scrollIntoView({ block: "nearest" });
  }, [isOpen, highlightedIndex, visibleClients]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        clientDropdownRef.current &&
        !clientDropdownRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (visibleClients.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        shouldScrollIntoViewRef.current = true;
        setHighlightedIndex((prev) =>
          prev < 0 ? 0 : (prev + 1) % visibleClients.length
        );
        return;
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        shouldScrollIntoViewRef.current = true;
        setHighlightedIndex((prev) =>
          prev <= 0 ? visibleClients.length - 1 : prev - 1
        );
        return;
      }

      if (e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        if (target instanceof HTMLButtonElement) return;
        const activeEntry =
          highlightedIndex >= 0 ? visibleClients[highlightedIndex] : undefined;
        if (!activeEntry) return;
        e.preventDefault();
        onSelectClient(activeEntry.client);
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, visibleClients, highlightedIndex, onSelectClient, onClose]);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border-b pb-3.5"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      {/* Левая группа: кнопка списка клиентов + разделитель + активная компания */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div className="relative inline-block shrink-0" ref={clientDropdownRef}>
          <button
            type="button"
            onClick={onToggleOpen}
            className="ex-control ex-focus-ring inline-flex h-8 items-center gap-2 px-3 text-xs font-medium cursor-pointer select-none"
            style={{ borderColor: isOpen ? "var(--accent)" : undefined }}
            title="Выбрать компанию клиента"
          >
            <span>Клиенты</span>
            <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
              {clients.length}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-200",
                isOpen && "rotate-180"
              )}
              style={{ color: isOpen ? "var(--accent)" : "var(--ink-muted)" }}
              strokeWidth={1.85}
            />
          </button>

          <AnimatePresence>
            {isOpen && (
              <motion.div
                initial={{ opacity: 0, y: -5, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.985 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="ex-glass-popover absolute left-0 z-50 mt-1.5 flex w-[min(calc(100vw-2rem),420px)] max-h-[min(520px,calc(100vh-140px))] flex-col overflow-hidden p-3 select-none"
                style={{ color: "var(--ink-primary)" }}
              >
                <div className="shrink-0">
                  <div
                    className="mb-2.5 flex items-baseline justify-between gap-2 border-b pb-2 text-xs"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <span className="font-semibold">Портфель клиентов</span>
                    <span
                      className="tabular-nums"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {clients.length}{" "}
                      {pluralizeRu(clients.length, [
                        "компания",
                        "компании",
                        "компаний",
                      ])}
                    </span>
                  </div>

                  {/* Поиск */}
                  <div className="relative mb-2.5">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                      style={{ color: "var(--ink-muted)" }}
                    />
                    <input
                      ref={searchInputRef}
                      id="clients-dropdown-search"
                      name="clients_search"
                      aria-label="Поиск компании или контакта"
                      type="text"
                      value={clientSearchQuery}
                      onChange={(e) => onSearchQueryChange(e.target.value)}
                      placeholder="Поиск компании или контакта…"
                      className="ex-input h-8 w-full pl-8 pr-8 text-xs"
                    />
                    {clientSearchQuery.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onSearchQueryChange("");
                          searchInputRef.current?.focus();
                        }}
                        aria-label="Очистить поиск"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Фильтр по статусам */}
                  <div className="mb-2.5 flex flex-wrap gap-1.5">
                    {STATUS_FILTER_OPTIONS.map((option) => {
                      const isActive = clientStatusFilter === option.id;
                      const count = statusCounts[option.id];
                      return (
                        <button
                          key={option.id}
                          type="button"
                          data-active={isActive}
                          onClick={() => onStatusFilterChange(option.id)}
                          className="ex-chip-toggle ex-focus-ring inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium tabular-nums cursor-pointer"
                        >
                          <span>{option.label}</span>
                          <span className="opacity-70">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredClients.length === 0 ? (
                  <p
                    className="py-6 text-center text-xs"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Компании не найдены
                  </p>
                ) : (
                  <div
                    role="listbox"
                    aria-label="Список клиентов"
                    className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5 scrollbar-thin"
                  >
                    {visibleClients.map(({ client, status }, idx) => {
                      const isSelected = client.id === selectedClientId;
                      const isHighlighted = idx === highlightedIndex;
                      const statusMeta = STATUS_META[status];

                      return (
                        <div
                          key={client.id}
                          ref={(el) => {
                            if (el) rowRefs.current.set(client.id, el);
                            else rowRefs.current.delete(client.id);
                          }}
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => {
                            onSelectClient(client);
                            onClose();
                          }}
                          className="group flex items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-2 transition-colors cursor-pointer"
                          style={{
                            backgroundColor:
                              isSelected || isHighlighted
                                ? "var(--bg-well)"
                                : "transparent",
                          }}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2">
                            <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                              {isSelected && (
                                <Check
                                  className="h-3.5 w-3.5"
                                  style={{ color: "var(--accent)" }}
                                  strokeWidth={2.25}
                                />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div
                                className={cn(
                                  "truncate text-xs leading-snug",
                                  isSelected ? "font-semibold" : "font-medium"
                                )}
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {client.company_name}
                              </div>
                              <div
                                className="mt-0.5 truncate text-xs"
                                style={{ color: "var(--ink-muted)" }}
                              >
                                {client.contact_person || "Контакт не указан"}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className="inline-flex items-center gap-1.5 text-xs"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              <StatusDot tone={statusMeta.tone} size="sm" />
                              <span>{statusMeta.label}</span>
                            </span>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onClose();
                                onEditClient(client);
                              }}
                              aria-label={`Редактировать клиента ${client.company_name}`}
                              title="Редактировать или архивировать клиента"
                              className="ex-btn-ghost flex h-6 w-6 items-center justify-center cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {filteredClients.length > visibleCount && (
                      <button
                        type="button"
                        onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                        className="ex-action-soft mt-1 w-full py-2 text-center text-xs font-medium tabular-nums cursor-pointer"
                      >
                        Показать ещё {Math.min(PAGE_SIZE, remaining)} (осталось{" "}
                        {remaining})
                      </button>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {activeClient && (
          <>
            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-4 w-px shrink-0"
              style={{ backgroundColor: "var(--border-control)" }}
            />
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
              <h1
                className="truncate text-[17px] font-semibold tracking-tight"
                style={{ color: "var(--ink-primary)" }}
              >
                {activeClient.company_name}
              </h1>
              {activeClient.contact_person && (
                <span
                  className="truncate text-xs"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {activeClient.contact_person}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Правая группа действий */}
      <div className="flex items-center gap-1.5 shrink-0">
        {activeClient && (
          <button
            type="button"
            onClick={() => onEditClient(activeClient)}
            className="ex-btn-ghost ex-focus-ring inline-flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium cursor-pointer"
          >
            <Pencil className="h-3 w-3" strokeWidth={1.75} />
            <span>Редактировать</span>
          </button>
        )}
        <button
          type="button"
          onClick={onCreateClient}
          className="ex-control ex-focus-ring inline-flex h-8 items-center gap-1.5 px-3 text-xs font-medium cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          <span>Новый клиент</span>
        </button>
      </div>
    </div>
  );
}
