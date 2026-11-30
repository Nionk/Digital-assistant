import * as React from "react";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import {
  useClientWorkspace,
  useGenerateSelectionPitchMutation,
  useManagerDashboard,
  useManagerEventsCatalog,
  useMatchClientMutation,
  usePublicShowcase,
  usePublishSelectionMutation,
} from "@/api/queries";
import type { ClientQueryExtracted, ClientSummaryOut } from "@/api/types";
import {
  computeClientFinancialSummary,
  createDefaultManualProfile,
  useManagerStore,
} from "@/store/useManagerStore";
import { useThemeStore } from "@/store/useThemeStore";
import { copyTextToClipboard } from "@/lib/clipboard";
import { ROLE_BADGE_LABELS, formatRub } from "@/lib/formatters";
import { ManagerHeader } from "./ManagerHeader";
import { NotesAndProfileSection } from "./NotesAndProfileSection";
import { BundleConstructorSection } from "./BundleConstructorSection";
import { FinancialAndPitchPanel } from "./FinancialAndPitchPanel";
import { PublishedShowcaseMonitor } from "./PublishedShowcaseMonitor";
import { EventsCatalogView } from "./EventsCatalogView";
import { EventDetailsDrawer } from "./EventDetailsDrawer";
import { ClientsSelectorDropdown } from "./workspace/ClientsSelectorDropdown";
import { ClientFormModal } from "./workspace/ClientFormModal";
import {
  BundleOnboardingEmptyState,
  PitchWaitingEmptyState,
  WorkspaceEmptyClientState,
  WorkspaceLoadingState,
} from "./workspace/WorkspaceStates";

/** Синтез читаемой сводки (>= 10 символов) для MatchRequestIn при сборке КП напрямую по параметрам без текста брифа. */
function buildSyntheticNotesFromProfile(profile: ClientQueryExtracted): string {
  const parts: string[] = [
    `Подбор по параметрам: бюджет до ${formatRub(profile.total_budget_max)}`,
    `${profile.target_events_count} площ.`,
  ];
  if (profile.cities.length > 0) {
    parts.push(`города: ${profile.cities.join(", ")}`);
  }
  if (profile.required_roles.length > 0) {
    parts.push(
      `роли: ${profile.required_roles.map((r) => ROLE_BADGE_LABELS[r]).join(", ")}`
    );
  }
  if (profile.themes_keywords.length > 0) {
    parts.push(`темы: ${profile.themes_keywords.join(", ")}`);
  }
  return parts.join("; ");
}

export function ManagerWorkspacePage() {
  const theme = useThemeStore((s) => s.theme);
  const { data: dashboard, isLoading: isDashboardLoading } =
    useManagerDashboard();

  const workspaceMode = useManagerStore((s) => s.workspaceMode);
  const selectedClientId = useManagerStore((s) => s.selectedClientId);
  const clientSearchQuery = useManagerStore((s) => s.clientSearchQuery);
  const clientStatusFilter = useManagerStore((s) => s.clientStatusFilter);
  const isNotesCollapsed = useManagerStore((s) => s.isNotesCollapsed);
  const activeNotesOverride = useManagerStore((s) =>
    s.selectedClientId !== null ? s.notesByClient[s.selectedClientId] : undefined
  );
  const activeMatchResult = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.matchResultByClient[s.selectedClientId]
      : undefined
  );
  const activeEditableProfile = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.editableProfileByClient[s.selectedClientId]
      : undefined
  );
  const activeIncludedEvents = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.includedEventsByClient[s.selectedClientId]
      : undefined
  );
  const activeSelectedTariffs = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.selectedTariffByClient[s.selectedClientId]
      : undefined
  );
  const activeCustomRationales = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.customRationaleByClient[s.selectedClientId]
      : undefined
  );
  const activePitchTextOverride = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.pitchTextByClient[s.selectedClientId]
      : undefined
  );
  const activePublishedInfo = useManagerStore((s) =>
    s.selectedClientId !== null
      ? s.publishedInfoByClient[s.selectedClientId]
      : undefined
  );
  const draftClientIds = useManagerStore(
    useShallow((s) => Object.keys(s.matchResultByClient).map(Number))
  );
  const publishedClientIds = useManagerStore(
    useShallow((s) => Object.keys(s.publishedInfoByClient).map(Number))
  );

  const setWorkspaceMode = useManagerStore((s) => s.setWorkspaceMode);
  const selectClient = useManagerStore((s) => s.selectClient);
  const clearSelectedClient = useManagerStore((s) => s.clearSelectedClient);
  const removeClientWorkspace = useManagerStore(
    (s) => s.removeClientWorkspace
  );
  const setClientSearchQuery = useManagerStore((s) => s.setClientSearchQuery);
  const setClientStatusFilter = useManagerStore((s) => s.setClientStatusFilter);
  const setClientNotes = useManagerStore((s) => s.setClientNotes);
  const syncClientNotes = useManagerStore((s) => s.syncClientNotes);
  const setNotesCollapsed = useManagerStore((s) => s.setNotesCollapsed);
  const hydrateMatchResponse = useManagerStore((s) => s.hydrateMatchResponse);
  const hydrateServerWorkspace = useManagerStore(
    (s) => s.hydrateServerWorkspace
  );
  const updateEditableProfile = useManagerStore((s) => s.updateEditableProfile);
  const toggleEventIncluded = useManagerStore((s) => s.toggleEventIncluded);
  const changeEventTariff = useManagerStore((s) => s.changeEventTariff);
  const updateEventRationale = useManagerStore((s) => s.updateEventRationale);
  const setPitchText = useManagerStore((s) => s.setPitchText);
  const setPublishedInfo = useManagerStore((s) => s.setPublishedInfo);
  const hydratePublishedShowcase = useManagerStore(
    (s) => s.hydratePublishedShowcase
  );

  const [isClientsDropdownOpen, setIsClientsDropdownOpen] =
    React.useState(false);
  const [selectedEventIdForDrawer, setSelectedEventIdForDrawer] =
    React.useState<number | null>(null);
  const [clientModalState, setClientModalState] = React.useState<{
    isOpen: boolean;
    mode: "create" | "edit";
    client: ClientSummaryOut | null;
  }>({ isOpen: false, mode: "create", client: null });

  const { data: catalogData } = useManagerEventsCatalog(
    Boolean(activeMatchResult) || selectedEventIdForDrawer !== null
  );

  const matchMutation = useMatchClientMutation();
  const publishMutation = usePublishSelectionMutation();
  const generatePitchMutation = useGenerateSelectionPitchMutation();

  const clients = dashboard?.clients || [];

  const selectedCatalogEventForDrawer = React.useMemo(() => {
    if (selectedEventIdForDrawer === null || !catalogData?.events) return null;
    return (
      catalogData.events.find(
        (ev) => ev.event_id === selectedEventIdForDrawer
      ) || null
    );
  }, [selectedEventIdForDrawer, catalogData?.events]);

  const handleToggleClientsDropdown = () => {
    setIsClientsDropdownOpen((prev) => !prev);
  };

  const handleCloseClientsDropdown = React.useCallback(() => {
    setIsClientsDropdownOpen(false);
  }, []);

  React.useEffect(() => {
    if (isDashboardLoading) return;
    if (clients.length === 0) {
      if (selectedClientId !== null) {
        clearSelectedClient();
      }
      return;
    }
    const existsInDashboard =
      selectedClientId !== null &&
      clients.some((c) => c.id === selectedClientId);
    if (!existsInDashboard) {
      const first = clients[0];
      selectClient(first.id, first.raw_manager_notes);
    }
  }, [
    isDashboardLoading,
    clients,
    selectedClientId,
    selectClient,
    clearSelectedClient,
  ]);

  const activeClient =
    clients.find((c) => c.id === selectedClientId) || null;
  const activeClientId = activeClient?.id ?? null;

  const needsWorkspaceSync = React.useMemo(() => {
    if (!activeClient) return false;
    if (!activeMatchResult) return true;
    if (
      activeClient.latest_selection_id != null &&
      activeClient.latest_selection_id > activeMatchResult.selection_id
    ) {
      return true;
    }
    if (
      activeClient.latest_selection_status === "published" &&
      activeClient.latest_selection_id != null &&
      activeClient.latest_selection_id === activeMatchResult.selection_id &&
      activePublishedInfo?.selectionId !== activeClient.latest_selection_id
    ) {
      return true;
    }
    return false;
  }, [activeClient, activeMatchResult, activePublishedInfo]);

  const { data: serverWorkspace, isFetching: isWorkspaceFetching } =
    useClientWorkspace(activeClientId, needsWorkspaceSync);

  React.useEffect(() => {
    if (!activeClient || !serverWorkspace) return;
    if (serverWorkspace.client_id !== activeClient.id) return;
    hydrateServerWorkspace(activeClient.id, serverWorkspace);
  }, [activeClient, serverWorkspace, hydrateServerWorkspace]);

  const currentNotes = activeClient
    ? (activeNotesOverride ?? activeClient.raw_manager_notes)
    : "";

  const activePitchText = activeClient
    ? (activePitchTextOverride ??
      activeMatchResult?.generated_pitch_text ??
      "")
    : "";

  const computedSummary = React.useMemo(
    () =>
      activeClientId !== null
        ? computeClientFinancialSummary(
            useManagerStore.getState(),
            activeClientId
          )
        : null,
    [
      activeClientId,
      activeMatchResult,
      activeIncludedEvents,
      activeSelectedTariffs,
      activeCustomRationales,
      activeEditableProfile,
    ]
  );

  const activeMagicToken = activeClient
    ? activePublishedInfo?.magicToken || activeClient.magic_token
    : null;

  const activePublishedUrl = activeMagicToken
    ? `/s/${activeMagicToken}`
    : null;

  const { data: hydratedShowcase } = usePublicShowcase(activeMagicToken, 0);

  React.useEffect(() => {
    if (!activeClient || !activeMagicToken || !hydratedShowcase) return;
    if (
      activePublishedInfo?.magicToken === activeMagicToken &&
      activePublishedInfo.selectionId === hydratedShowcase.selection_id &&
      activePublishedInfo.totalPrice === hydratedShowcase.total_price
    ) {
      return;
    }
    hydratePublishedShowcase(
      activeClient.id,
      activeMagicToken,
      hydratedShowcase
    );
  }, [
    activeClient,
    activeMagicToken,
    hydratedShowcase,
    activePublishedInfo,
    hydratePublishedShowcase,
  ]);

  const activeSelectionId = React.useMemo(() => {
    if (!activeClient || !activeMagicToken) return null;
    if (
      activePublishedInfo?.magicToken === activeMagicToken &&
      activePublishedInfo.selectionId != null
    ) {
      return activePublishedInfo.selectionId;
    }
    if (hydratedShowcase?.selection_id != null) {
      return hydratedShowcase.selection_id;
    }
    if (activeClient.magic_token === activeMagicToken) {
      return activeClient.latest_selection_id ?? null;
    }
    return null;
  }, [activeClient, activeMagicToken, activePublishedInfo, hydratedShowcase]);

  const activePublishedSummary = React.useMemo(() => {
    if (!activeMagicToken) return null;
    if (activePublishedInfo?.magicToken === activeMagicToken) {
      return {
        totalPrice:
          hydratedShowcase?.total_price ?? activePublishedInfo.totalPrice,
        totalEventsCount: hydratedShowcase?.items.length,
      };
    }
    if (hydratedShowcase) {
      return {
        totalPrice: hydratedShowcase.total_price,
        totalEventsCount: hydratedShowcase.items.length,
      };
    }
    return null;
  }, [activeMagicToken, activePublishedInfo, hydratedShowcase]);

  const draftClientIdSet = React.useMemo(
    () => new Set(draftClientIds),
    [draftClientIds]
  );
  const publishedClientIdSet = React.useMemo(
    () => new Set(publishedClientIds),
    [publishedClientIds]
  );

  const handleRunInitialMatch = async () => {
    if (!activeClient) return;
    if (currentNotes.trim().length < 10) {
      toast.error(
        "Введите более подробный конспект встречи (минимум 10 символов)"
      );
      return;
    }
    try {
      const res = await matchMutation.mutateAsync({
        clientId: activeClient.id,
        payload: {
          raw_manager_notes: currentNotes,
          override_profile: null,
        },
      });
      hydrateMatchResponse(activeClient.id, res);
      if (!res.primary_bundle && res.alternative_items.length === 0) {
        toast.warning(
          "По заданным критериям не найдено подходящих мероприятий с известной стоимостью."
        );
      } else {
        const primaryCount = res.primary_bundle?.items.length ?? 0;
        const altCount = res.alternative_items.length;
        toast.success(
          primaryCount > 0
            ? `Сформирован оптимальный пакет (${primaryCount} площ.)${altCount > 0 ? ` и ${altCount} доп. предложений` : ""}. Календарь сверен.`
            : `Найдено дополнительных предложений: ${altCount}.`
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Не удалось выполнить подбор мероприятий"
      );
    }
  };

  const handleRematchWithOverride = async (
    profileOverride?: ClientQueryExtracted
  ) => {
    if (!activeClient) return;
    const profileToUse =
      profileOverride ?? activeEditableProfile ?? createDefaultManualProfile();

    if (
      !Number.isFinite(profileToUse.total_budget_max) ||
      profileToUse.total_budget_max <= 0
    ) {
      toast.error("Максимальный бюджет должен быть больше нуля");
      return;
    }
    if (
      profileToUse.date_from &&
      profileToUse.date_to &&
      profileToUse.date_to < profileToUse.date_from
    ) {
      toast.error("Дата окончания периода не может быть раньше даты начала");
      return;
    }

    const syntheticSummary = buildSyntheticNotesFromProfile(profileToUse);
    const resolvedNotes =
      currentNotes.trim().length >= 10
        ? currentNotes.trim()
        : activeClient.raw_manager_notes.trim().length >= 10
          ? activeClient.raw_manager_notes.trim()
          : syntheticSummary;

    const normalizedProfile: ClientQueryExtracted = {
      ...profileToUse,
      semantic_search_query:
        profileToUse.semantic_search_query.trim() || syntheticSummary,
    };

    try {
      const res = await matchMutation.mutateAsync({
        clientId: activeClient.id,
        payload: {
          raw_manager_notes: resolvedNotes,
          override_profile: normalizedProfile,
        },
      });
      hydrateMatchResponse(activeClient.id, res);
      if (!res.primary_bundle && res.alternative_items.length === 0) {
        toast.warning(
          "По выбранным параметрам площадки не найдены — смягчите бюджет, даты или города."
        );
      } else {
        toast.success("Пакет подобран по заданным параметрам");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Ошибка при подборе пакета"
      );
    }
  };

  const handleGeneratePitch = async () => {
    if (!activeClient || !activeMatchResult || !computedSummary) return;
    if (computedSummary.finalItemsPayload.length === 0) {
      toast.error("Выберите хотя бы одно мероприятие в конструкторе");
      return;
    }

    try {
      const res = await generatePitchMutation.mutateAsync({
        selectionId: activeMatchResult.selection_id,
        payload: {
          final_items: computedSummary.finalItemsPayload,
          raw_manager_notes: currentNotes.trim() || null,
          total_budget_max:
            computedSummary.budgetMax > 0 ? computedSummary.budgetMax : null,
          include_budget_limit: !(
            activeEditableProfile?.budget_is_assumed ?? false
          ),
        },
      });
      setPitchText(activeClient.id, res.generated_pitch_text);
      if (res.used_llm) {
        toast.success("Обращение к клиенту обновлено с помощью ИИ");
      } else {
        toast.info(
          "Сервис генерации временно недоступен — подставлен базовый шаблон"
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Не удалось обновить обращение"
      );
    }
  };

  const handleCopyShowcaseLink = async (
    relativeUrl: string
  ): Promise<boolean> => {
    const fullUrl = `${window.location.origin}${relativeUrl}`;
    return copyTextToClipboard(fullUrl, {
      successMessage: "Персональная ссылка скопирована в буфер обмена",
    });
  };

  const handlePublishSelection = async () => {
    if (!activeClient || !activeMatchResult || !computedSummary) return;
    if (computedSummary.finalItemsPayload.length === 0) {
      toast.error("Выберите хотя бы одно мероприятие для публикации витрины");
      return;
    }

    try {
      const res = await publishMutation.mutateAsync({
        selectionId: activeMatchResult.selection_id,
        payload: {
          final_items: computedSummary.finalItemsPayload,
          final_pitch_text: activePitchText,
        },
      });

      setPublishedInfo(activeClient.id, {
        selectionId: activeMatchResult.selection_id,
        magicToken: res.magic_token,
        publicUrl: res.public_showcase_url,
        totalPrice: res.total_package_price,
      });

      const fullUrl = `${window.location.origin}${res.public_showcase_url}`;
      const copied = await copyTextToClipboard(fullUrl, {
        successMessage:
          "Персональная витрина опубликована! Ссылка скопирована в буфер обмена.",
        errorMessage:
          "Витрина опубликована, но скопировать ссылку автоматически не удалось.",
      });
      if (!copied) {
        toast.success("Персональная витрина клиента опубликована!");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Ошибка при публикации витрины"
      );
    }
  };

  return (
    <div
      data-theme={theme}
      className="flex h-screen flex-col overflow-hidden"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--ink-primary)",
      }}
    >
      {/* Единая sticky-шапка кабинета менеджера */}
      <ManagerHeader
        workspaceMode={workspaceMode}
        onModeChange={setWorkspaceMode}
      />

      {workspaceMode === "catalog" ? (
        <main className="flex-1 min-h-0 overflow-y-auto scrollbar-thin ex-scroll-stable">
          <EventsCatalogView />
        </main>
      ) : (
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          <main className="flex-1 min-h-0 overflow-y-auto px-4 py-5 sm:px-6 scrollbar-thin ex-scroll-stable">
            <div className="mx-auto max-w-[1400px] space-y-4">
              {/* Единая строка активного клиента */}
              <ClientsSelectorDropdown
                clients={clients}
                activeClient={activeClient}
                selectedClientId={selectedClientId}
                clientSearchQuery={clientSearchQuery}
                clientStatusFilter={clientStatusFilter}
                isOpen={isClientsDropdownOpen}
                draftClientIdSet={draftClientIdSet}
                publishedClientIdSet={publishedClientIdSet}
                onToggleOpen={handleToggleClientsDropdown}
                onClose={handleCloseClientsDropdown}
                onSearchQueryChange={setClientSearchQuery}
                onStatusFilterChange={setClientStatusFilter}
                onSelectClient={(client) =>
                  selectClient(client.id, client.raw_manager_notes)
                }
                onCreateClient={() =>
                  setClientModalState({
                    isOpen: true,
                    mode: "create",
                    client: null,
                  })
                }
                onEditClient={(client) =>
                  setClientModalState({ isOpen: true, mode: "edit", client })
                }
              />

              {isDashboardLoading ? (
                <WorkspaceLoadingState />
              ) : !activeClient ? (
                <WorkspaceEmptyClientState
                  hasClients={clients.length > 0}
                  onOpenClientsDropdown={handleToggleClientsDropdown}
                  onCreateClient={() =>
                    setClientModalState({
                      isOpen: true,
                      mode: "create",
                      client: null,
                    })
                  }
                />
              ) : (
                <motion.div
                  key={activeClient.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-4"
                >
                  {/* Умный компактный монитор опубликованной витрины (Вариант A) */}
                  {activeMagicToken && (
                    <PublishedShowcaseMonitor
                      selectionId={activeSelectionId}
                      magicToken={activeMagicToken}
                      publishedSummary={activePublishedSummary}
                      showcaseItems={hydratedShowcase?.items}
                      onCopyLink={handleCopyShowcaseLink}
                    />
                  )}

                  {/* Сетка 8/4 */}
                  <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
                    <div className="space-y-5 xl:col-span-8">
                      <NotesAndProfileSection
                        notes={currentNotes}
                        onNotesChange={(val) =>
                          setClientNotes(activeClient.id, val)
                        }
                        isCollapsed={isNotesCollapsed}
                        onToggleCollapsed={setNotesCollapsed}
                        isMatching={matchMutation.isPending}
                        hasMatchResult={Boolean(activeMatchResult)}
                        editableProfile={activeEditableProfile}
                        onUpdateProfile={(updater) =>
                          updateEditableProfile(activeClient.id, updater)
                        }
                        onRunInitialMatch={handleRunInitialMatch}
                        onRematchWithOverride={handleRematchWithOverride}
                      />

                      {activeMatchResult && computedSummary ? (
                        <motion.div
                          key={`bundle-section-${activeMatchResult.selection_id}`}
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        >
                          <BundleConstructorSection
                            primaryBundle={activeMatchResult.primary_bundle}
                            summary={computedSummary}
                            onToggleEventIncluded={(evId) =>
                              toggleEventIncluded(activeClient.id, evId)
                            }
                            onChangeEventTariff={(evId, tarId) =>
                              changeEventTariff(activeClient.id, evId, tarId)
                            }
                            onUpdateEventRationale={(evId, text) =>
                              updateEventRationale(activeClient.id, evId, text)
                            }
                            onOpenEventDetails={(evId) =>
                              setSelectedEventIdForDrawer(evId)
                            }
                          />
                        </motion.div>
                      ) : (
                        !matchMutation.isPending &&
                        (needsWorkspaceSync && isWorkspaceFetching ? (
                          <div
                            key="bundle-hydrating"
                            className="ex-sheet flex h-40 items-center justify-center text-xs"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            Загрузка сохранённой подборки клиента…
                          </div>
                        ) : (
                          <BundleOnboardingEmptyState key="bundle-empty" />
                        ))
                      )}
                    </div>

                    <div className="xl:col-span-4">
                      {activeMatchResult && computedSummary ? (
                        <motion.div
                          key={`pitch-panel-${activeMatchResult.selection_id}`}
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.2,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        >
                          <FinancialAndPitchPanel
                            companyName={activeClient.company_name}
                            summary={computedSummary}
                            pitchText={activePitchText}
                            onPitchChange={(text) =>
                              setPitchText(activeClient.id, text)
                            }
                            onGeneratePitch={handleGeneratePitch}
                            isGeneratingPitch={generatePitchMutation.isPending}
                            onPublish={handlePublishSelection}
                            isPublishing={publishMutation.isPending}
                            publishedUrl={activePublishedUrl}
                            onCopyLink={handleCopyShowcaseLink}
                          />
                        </motion.div>
                      ) : (
                        <PitchWaitingEmptyState key="pitch-empty" />
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </div>
          </main>

          <EventDetailsDrawer
            event={selectedCatalogEventForDrawer}
            eventId={selectedEventIdForDrawer}
            isOpen={selectedEventIdForDrawer !== null}
            onClose={() => setSelectedEventIdForDrawer(null)}
          />
        </div>
      )}

      <ClientFormModal
        isOpen={clientModalState.isOpen}
        mode={clientModalState.mode}
        client={clientModalState.client}
        onClose={() =>
          setClientModalState((prev) => ({ ...prev, isOpen: false }))
        }
        onCreated={(created) => {
          selectClient(created.id, created.raw_manager_notes);
        }}
        onUpdated={(updated) => {
          syncClientNotes(updated.id, updated.raw_manager_notes);
        }}
        onArchived={(archived) => {
          removeClientWorkspace(archived.id);
        }}
      />
    </div>
  );
}
