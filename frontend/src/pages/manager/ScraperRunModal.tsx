import * as React from "react";
import { History, Play, Radar, Settings2 } from "lucide-react";
import {
  useLatestScraperRun,
  useScraperRuns,
  useScraperSources,
} from "@/api/queries";
import type { ScraperSourceKey } from "@/api/types";
import { ModalDialog } from "@/components/ui/modal-dialog";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/components/ui/segmented-control";
import { StatusDot } from "@/components/ui/status-dot";
import { ScraperHistoryTab } from "./scraper/ScraperHistoryTab";
import { ScraperRunTab } from "./scraper/ScraperRunTab";
import { ScraperSourcesTab } from "./scraper/ScraperSourcesTab";

interface ScraperRunModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenEventDetails?: (eventId: number) => void;
}

type ModalTab = "run" | "sources" | "history";

export function ScraperRunModal({
  isOpen,
  onClose,
  onOpenEventDetails,
}: ScraperRunModalProps) {
  const [activeTab, setActiveTab] = React.useState<ModalTab>("run");
  const [selectedSource, setSelectedSource] =
    React.useState<ScraperSourceKey>("all");

  const sourcesQuery = useScraperSources(isOpen);
  const latestRunQuery = useLatestScraperRun(isOpen);
  const runsHistoryQuery = useScraperRuns(15, isOpen);

  const sources = React.useMemo(
    () => sourcesQuery.data ?? [],
    [sourcesQuery.data]
  );

  React.useEffect(() => {
    if (
      selectedSource !== "all" &&
      sources.length > 0 &&
      !sources.some((src) => src.source_key === selectedSource)
    ) {
      setSelectedSource("all");
    }
  }, [sources, selectedSource]);

  const isLatestActive =
    latestRunQuery.data?.status === "queued" ||
    latestRunQuery.data?.status === "running";

  const handleQuickRunSource = (sourceKey: string) => {
    setSelectedSource(sourceKey);
    setActiveTab("run");
  };

  const tabOptions: SegmentedOption<ModalTab>[] = React.useMemo(
    () => [
      {
        value: "run",
        label: "Запуск и прогресс",
        icon: isLatestActive ? (
          <StatusDot tone="success" size="sm" pulse />
        ) : (
          <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
        ),
      },
      {
        value: "sources",
        label: "Площадки и настройки",
        icon: <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />,
        badge: sources.length > 0 ? sources.length : undefined,
      },
      {
        value: "history",
        label: "История прогонов",
        icon: <History className="h-3.5 w-3.5" strokeWidth={1.75} />,
        badge:
          runsHistoryQuery.data?.items &&
          runsHistoryQuery.data.items.length > 0
            ? runsHistoryQuery.data.items.length
            : undefined,
      },
    ],
    [isLatestActive, sources.length, runsHistoryQuery.data?.items]
  );

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Центр управления парсером площадок"
      subtitle="Запуск обхода, настройка источников и история сборов"
      icon={<Radar className="h-4 w-4" strokeWidth={1.85} />}
      maxWidthClassName="max-w-3xl"
      footer={
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="ex-control ex-focus-ring inline-flex h-8 items-center px-4 text-xs font-medium cursor-pointer"
            style={{ color: "var(--ink-primary)" }}
          >
            Закрыть
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <SegmentedControl
          value={activeTab}
          options={tabOptions}
          onChange={setActiveTab}
          layoutId="scraperModalTabs"
          fullWidth
          size="md"
          ariaLabel="Разделы центра управления парсером"
        />

        {/* Контент вкладок (сохраняем состояние при переключении пока модалка открыта) */}
        <div
          role="tabpanel"
          hidden={activeTab !== "run"}
          className={activeTab !== "run" ? "hidden" : undefined}
        >
          <ScraperRunTab
            sources={sources}
            isLoadingSources={sourcesQuery.isLoading}
            selectedSource={selectedSource}
            onSelectSource={setSelectedSource}
            latestRun={latestRunQuery.data}
            isLoadingLatestRun={latestRunQuery.isLoading}
            onSwitchToSourcesTab={() => setActiveTab("sources")}
            onOpenEventDetails={onOpenEventDetails}
          />
        </div>

        <div
          role="tabpanel"
          hidden={activeTab !== "sources"}
          className={activeTab !== "sources" ? "hidden" : undefined}
        >
          <ScraperSourcesTab
            sources={sources}
            isLoading={sourcesQuery.isLoading}
            onQuickRunSource={handleQuickRunSource}
          />
        </div>

        <div
          role="tabpanel"
          hidden={activeTab !== "history"}
          className={activeTab !== "history" ? "hidden" : undefined}
        >
          <ScraperHistoryTab
            runs={runsHistoryQuery.data?.items ?? []}
            isLoading={runsHistoryQuery.isLoading}
            sources={sources}
            onOpenEventDetails={onOpenEventDetails}
          />
        </div>
      </div>
    </ModalDialog>
  );
}
