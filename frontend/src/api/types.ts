import type { components } from "./schema";

type Schema<K extends keyof components["schemas"]> = components["schemas"][K];

/**
 * Доменные TypeScript-контракты поверх автосгенерированной OpenAPI-схемы (src/api/schema.d.ts).
 * Источник правды: backend/openapi.json -> npm run gen:api.
 *
 * Примечание: FastAPI/Pydantic v2 при сериализации ответов всегда включает все поля
 * (включая значения `null` и пустые списки), поэтому для *Out-схем используется Required<...>,
 * тогда как *In-схемы сохраняют точные необязательные поля из OpenAPI.
 */

export type EventFormat = Schema<"CatalogEventItemOut">["event_format"];

export type ParticipationRole = Schema<"TariffOptionOut">["participation_role"];

export type EventDataStatus = Schema<"CatalogEventItemOut">["data_status"];

export type SelectionStatus = NonNullable<
  Schema<"ClientSummaryOut">["latest_selection_status"]
>;

export type ClientReactionStatus =
  Schema<"ShowcaseEventItemOut">["client_reaction"];

export type ProfileSource = Schema<"ClientQueryExtracted">["profile_source"];

export type ScraperSourceKey = string;

export type ScraperAdapterType = Schema<"ScraperSourceOut">["adapter_type"];

export type ScraperRunStatus = Schema<"ScraperRunOut">["status"];

export type ChatSenderRole = Schema<"ShowcaseChatMessageOut">["sender_role"];

// ---- Авторизация (/api/auth/*) ----
export type LoginRequestIn = Schema<"LoginRequestIn">;
export type ManagerUser = Required<Schema<"ManagerUser">>;
export type TokenOut = Omit<Required<Schema<"TokenOut">>, "user"> & {
  user: ManagerUser;
};

// ---- Кабинет менеджера (/api/manager/*) ----
export type ClientSummaryOut = Required<Schema<"ClientSummaryOut">>;
export type ClientCreateIn = {
  company_name: string;
  contact_person?: string | null;
  raw_manager_notes?: string | null;
};
export type ClientUpdateIn = Schema<"ClientUpdateIn">;
export type ManagerDashboardOut = {
  clients: ClientSummaryOut[];
};

export type TariffOptionOut = Required<Schema<"TariffOptionOut">>;
export type EventDocumentOut = Required<Schema<"EventDocumentOut">>;

export type CatalogEventItemOut = Omit<
  Required<Schema<"CatalogEventItemOut">>,
  "tariffs" | "documents"
> & {
  tariffs: TariffOptionOut[];
  documents: EventDocumentOut[];
};

export type EventDetailOut = Omit<
  Required<Schema<"EventDetailOut">>,
  "tariffs" | "documents"
> & {
  tariffs: TariffOptionOut[];
  documents: EventDocumentOut[];
};

export type EventTariffWriteIn = Schema<"EventTariffWriteIn">;
export type EventCreateManualIn = Schema<"EventCreateManualIn">;
export type EventUpdateIn = Schema<"EventUpdateIn">;

export type ManagerEventsCatalogOut = {
  total_count: number;
  events: CatalogEventItemOut[];
};

export interface CatalogEventsFilterParams {
  city?: string | null;
  event_format?: EventFormat | null;
  data_status?: EventDataStatus | null;
  date_from?: string | null;
  date_to?: string | null;
}

export interface EventUploadIn {
  file?: File | null;
  raw_text?: string | null;
  source_url?: string | null;
  event_id?: number | null;
}

export type EventUploadOut = Required<Schema<"EventUploadOut">>;
export type EventArchiveOut = Required<Schema<"EventArchiveOut">>;
export type EventRefreshIn = Schema<"EventRefreshIn">;
export type EventRefreshOut = Schema<"EventRefreshOut">;
export type EventRefreshStatusOut = Schema<"EventRefreshStatusOut">;

export type ScraperRunIn = Omit<
  Schema<"ScraperRunIn">,
  "dry_run" | "max_urls_per_source"
> & {
  dry_run?: boolean;
  max_urls_per_source?: number | null;
};
export type ScraperRunOut = Required<Schema<"ScraperRunOut">>;

export type ScraperSourceOut = Required<Schema<"ScraperSourceOut">>;
export type ScraperSourceCreateIn = Schema<"ScraperSourceCreateIn">;
export type ScraperSourceUpdateIn = Schema<"ScraperSourceUpdateIn">;
export type ScraperSourceDeleteOut = Required<Schema<"ScraperSourceDeleteOut">>;

export type ScraperSourcePreviewIn = Schema<"ScraperSourcePreviewIn">;
export type ScraperPreviewCandidateOut = Required<
  Schema<"ScraperPreviewCandidateOut">
>;
export type ScraperSourcePreviewOut = Omit<
  Required<Schema<"ScraperSourcePreviewOut">>,
  "sample_candidates"
> & {
  sample_candidates: ScraperPreviewCandidateOut[];
};

export type ScraperRunSavedEventOut = Required<
  Schema<"ScraperRunSavedEventOut">
>;
export type ScraperRunSourceLogOut = Omit<
  Required<Schema<"ScraperRunSourceLogOut">>,
  "saved_events"
> & {
  saved_events: ScraperRunSavedEventOut[];
};
export type ScraperRunDetailOut = Omit<
  Required<Schema<"ScraperRunDetailOut">>,
  "source_logs"
> & {
  source_logs: ScraperRunSourceLogOut[];
};
export type ScraperRunsListOut = {
  items: ScraperRunDetailOut[];
};

export type ClientQueryExtracted = Required<Schema<"ClientQueryExtracted">>;

export type MatchRequestIn = {
  raw_manager_notes: string;
  override_profile?: ClientQueryExtracted | null;
};

export type BundleEventItemOut = Omit<
  Required<Schema<"BundleEventItemOut">>,
  "recommended_tariff" | "available_tariffs"
> & {
  recommended_tariff: TariffOptionOut;
  available_tariffs: TariffOptionOut[];
};

export type PrimaryBundleOut = Omit<
  Required<Schema<"PrimaryBundleOut">>,
  "items"
> & {
  items: BundleEventItemOut[];
};

export type MatchResponseOut = Omit<
  Required<Schema<"MatchResponseOut">>,
  "extracted_profile" | "primary_bundle" | "alternative_items"
> & {
  extracted_profile: ClientQueryExtracted;
  primary_bundle: PrimaryBundleOut | null;
  alternative_items: BundleEventItemOut[];
};

export type WorkspaceSelectionOut = Omit<
  Required<Schema<"WorkspaceSelectionOut">>,
  "primary_bundle" | "alternative_items"
> & {
  primary_bundle: PrimaryBundleOut | null;
  alternative_items: BundleEventItemOut[];
};

export type ClientWorkspaceOut = Omit<
  Required<Schema<"ClientWorkspaceOut">>,
  "extracted_profile" | "selection"
> & {
  extracted_profile: ClientQueryExtracted | null;
  selection: WorkspaceSelectionOut | null;
};

export type SelectedEventTariffPairIn = Schema<"SelectedEventTariffPairIn">;
export type GeneratePitchIn = Schema<"GeneratePitchIn">;
export type GeneratePitchOut = Required<Schema<"GeneratePitchOut">>;
export type PublishSelectionIn = Schema<"PublishSelectionIn">;
export type PublishSelectionOut = Required<Schema<"PublishSelectionOut">>;

export type SelectionItemReactionActivity = Required<
  Schema<"SelectionItemReactionActivity">
>;
export type SelectionQuestionActivity = Required<
  Schema<"SelectionQuestionActivity">
>;
export type SelectionResolvedReplyOut = Required<
  Schema<"SelectionResolvedReplyOut">
>;
export type SelectionResolvedQuestionActivity = Omit<
  Required<Schema<"SelectionResolvedQuestionActivity">>,
  "replies"
> & {
  replies: SelectionResolvedReplyOut[];
};
export type SelectionActivityOut = {
  selection_id: number;
  reactions: SelectionItemReactionActivity[];
  pending_questions: SelectionQuestionActivity[];
  resolved_questions: SelectionResolvedQuestionActivity[];
};

export type ManagerReplyIn = Schema<"ManagerReplyIn">;
export type ManagerReplyOut = Required<Schema<"ManagerReplyOut">>;

// ---- Публичная витрина клиента (/api/public/s/{magic_token}/*) ----
export type ShowcaseChatMessageOut = Required<Schema<"ShowcaseChatMessageOut">>;

export type ShowcaseEventItemOut = Omit<
  Required<Schema<"ShowcaseEventItemOut">>,
  "chat_messages"
> & {
  chat_messages: ShowcaseChatMessageOut[];
};

export type ShowcaseViewOut = Omit<
  Required<Schema<"ShowcaseViewOut">>,
  "items"
> & {
  items: ShowcaseEventItemOut[];
};

export type ClientReactionIn = Schema<"ClientReactionIn">;
export type ClientReactionOut = Required<Schema<"ClientReactionOut">>;

export type AskRegulationQuestionIn = Schema<"AskRegulationQuestionIn">;
export type AskRegulationQuestionOut = Required<
  Schema<"AskRegulationQuestionOut">
>;

export type EscalateQuestionIn = Schema<"EscalateQuestionIn">;
export type EscalateQuestionOut = Required<Schema<"EscalateQuestionOut">>;
