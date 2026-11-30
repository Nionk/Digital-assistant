import type {
  BundleEventItemOut,
  ClientQueryExtracted,
  MatchResponseOut,
  SelectedEventTariffPairIn,
  TariffOptionOut,
} from "@/api/types";
import { checkDateConflicts } from "@/lib/formatters";

export interface ComputedBundleItem {
  item: BundleEventItemOut;
  isAlternative: boolean;
  isIncluded: boolean;
  selectedTariff: TariffOptionOut;
  rationale: string;
}

export interface ComputedFinancialSummary {
  rows: ComputedBundleItem[];
  includedRows: ComputedBundleItem[];
  totalPrice: number;
  freeIncludedCount: number;
  hasDateConflict: boolean;
  conflictDescription: string | null;
  budgetMax: number;
  isOverBudget: boolean;
  isWithinTolerance10Pct: boolean;
  finalItemsPayload: SelectedEventTariffPairIn[];
}

export interface BundleCalculationState {
  matchResultByClient: Record<number, MatchResponseOut>;
  includedEventsByClient: Record<number, Record<number, boolean>>;
  selectedTariffByClient: Record<number, Record<string, number>>;
  customRationaleByClient: Record<number, Record<string, string>>;
  editableProfileByClient: Record<number, ClientQueryExtracted>;
}

function buildComputedBundleRow(
  item: BundleEventItemOut,
  isAlternative: boolean,
  defaultIncluded: boolean,
  includedMap: Record<number, boolean>,
  tariffMap: Record<string, number>,
  rationaleMap: Record<string, string>
): ComputedBundleItem {
  const slotKey = String(item.event_id);
  const chosenTariffId = tariffMap[slotKey] ?? item.recommended_tariff.tariff_id;
  const selectedTariff =
    item.available_tariffs.find((t) => t.tariff_id === chosenTariffId) ||
    item.recommended_tariff;

  return {
    item,
    isAlternative,
    isIncluded: includedMap[item.event_id] ?? defaultIncluded,
    selectedTariff,
    rationale: rationaleMap[slotKey] ?? item.ai_rationale,
  };
}

/**
 * Чистая детерминированная функция расчета бюджета и проверки календаря
 * по текущему состоянию конструктора менеджера.
 */
export function computeClientFinancialSummary(
  state: BundleCalculationState,
  clientId: number | null
): ComputedFinancialSummary | null {
  if (!clientId) return null;
  const matchRes = state.matchResultByClient[clientId];
  if (!matchRes) return null;

  const includedMap = state.includedEventsByClient[clientId] || {};
  const tariffMap = state.selectedTariffByClient[clientId] || {};
  const rationaleMap = state.customRationaleByClient[clientId] || {};
  const profile =
    state.editableProfileByClient[clientId] || matchRes.extracted_profile;

  const rows: ComputedBundleItem[] = [];
  const seenEventIds = new Set<number>();

  if (matchRes.primary_bundle) {
    for (const item of matchRes.primary_bundle.items) {
      if (seenEventIds.has(item.event_id)) continue;
      seenEventIds.add(item.event_id);
      rows.push(
        buildComputedBundleRow(
          item,
          false,
          true,
          includedMap,
          tariffMap,
          rationaleMap
        )
      );
    }
  }

  for (const alt of matchRes.alternative_items) {
    if (seenEventIds.has(alt.event_id)) continue;
    seenEventIds.add(alt.event_id);
    rows.push(
      buildComputedBundleRow(
        alt,
        true,
        false,
        includedMap,
        tariffMap,
        rationaleMap
      )
    );
  }

  const includedRows = rows.filter((r) => r.isIncluded);

  let totalPrice = 0;
  let freeIncludedCount = 0;

  for (const row of includedRows) {
    const price = row.selectedTariff.price ?? 0;
    totalPrice += price;
    if (price === 0) {
      freeIncludedCount += 1;
    }
  }

  const conflictCheck = checkDateConflicts(
    includedRows.map((r) => ({
      event_id: r.item.event_id,
      canonical_title: r.item.canonical_title,
      start_date: r.item.start_date,
      end_date: r.item.end_date,
      is_online: r.item.is_online,
      city: r.item.city,
    }))
  );

  const budgetMax = profile.total_budget_max || 0;
  const isOverBudget = budgetMax > 0 && totalPrice > budgetMax;
  const isWithinTolerance10Pct =
    isOverBudget && totalPrice <= budgetMax * 1.1;

  const finalItemsPayload: SelectedEventTariffPairIn[] = includedRows.map(
    (r) => ({
      event_id: r.item.event_id,
      tariff_id: r.selectedTariff.tariff_id,
      ai_rationale: r.rationale,
    })
  );

  return {
    rows,
    includedRows,
    totalPrice: Math.round(totalPrice),
    freeIncludedCount,
    hasDateConflict: conflictCheck.hasConflict,
    conflictDescription: conflictCheck.conflictDescription,
    budgetMax,
    isOverBudget,
    isWithinTolerance10Pct,
    finalItemsPayload,
  };
}
