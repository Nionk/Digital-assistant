import itertools
from collections import defaultdict
from collections.abc import Sequence
from typing import cast

from app.models.models import EventTariff
from app.schemas.manager import ClientQueryExtracted, TariffOptionOut
from app.services.matcher.types import (
    EvaluatedCombo,
    ParticipationRole,
    ScoredEventCandidate,
    _normalize_participation_role,
)


def build_tariff_option(t: EventTariff) -> TariffOptionOut:
    """Переводит ORM-модель EventTariff в схему TariffOptionOut."""
    price = float(t.base_price) if t.base_price is not None else None
    return TariffOptionOut(
        tariff_id=t.id,
        tariff_name=t.tariff_name,
        participation_role=_normalize_participation_role(t.participation_role),
        price=price,
        is_vat_included=bool(t.is_vat_included),
        included_benefits=t.included_benefits,
    )


def has_offline_date_conflict(candidates: Sequence[ScoredEventCandidate]) -> bool:
    """
    Проверяет пересечение дат между двумя ОЧНЫМИ мероприятиями в комбинации.
    Онлайн-мероприятия могут совмещаться с очными без конфликта логистики.
    """
    offline_events = [c.event for c in candidates if not c.event.is_online]
    n = len(offline_events)
    for i in range(n):
        for j in range(i + 1, n):
            e1, e2 = offline_events[i], offline_events[j]
            if e1.start_date <= e2.end_date and e2.start_date <= e1.end_date:
                return True
    return False


def _tariff_sort_key(t: TariffOptionOut) -> float:
    """Ключ сортировки тарифов внутри одной роли одного события: минимальная известная цена."""
    return t.price if t.price is not None else float("inf")


def _pick_cheapest_by_role(
    priced_tariffs: list[TariffOptionOut],
    role: ParticipationRole,
) -> TariffOptionOut | None:
    """Возвращает самый выгодный тариф заданной роли с известной ценой или None."""
    matches = [t for t in priced_tariffs if t.price is not None and t.participation_role == role]
    return min(matches, key=_tariff_sort_key) if matches else None


def pick_best_tariff_for_role(
    priced_tariffs: list[TariffOptionOut],
    target_role: ParticipationRole,
    allow_role_fallback: bool = False,
) -> tuple[TariffOptionOut | None, bool]:
    """
    Выбирает оптимальный по цене тариф с известной стоимостью для заданной роли ('speaker', 'delegate', 'sponsor').
    Возвращает кортеж (TariffOptionOut | None, is_strict_role_match: bool).
    Спикерский слот при allow_role_fallback=True может быть заменен только на партнерский ('sponsor'),
    но никогда не подменяется на обычный билет посетителя ('delegate').
    """
    valid_priced = [t for t in priced_tariffs if t.price is not None]
    strict_match = _pick_cheapest_by_role(valid_priced, target_role)
    if strict_match is not None:
        return strict_match, True

    if not allow_role_fallback or not valid_priced:
        return None, False

    if target_role == "speaker":
        return _pick_cheapest_by_role(valid_priced, "sponsor"), False
    if target_role == "sponsor":
        return _pick_cheapest_by_role(valid_priced, "speaker"), False
    return min(valid_priced, key=_tariff_sort_key), False


def _build_evaluated_combo(
    combo: tuple[ScoredEventCandidate, ...],
    chosen_tariffs: list[TariffOptionOut],
    budget_max: float,
    strict_roles_ok: bool,
    date_conflict: bool,
) -> EvaluatedCombo:
    """Конструирует объект EvaluatedCombo с детерминированным расчетом стоимости и числа бесплатных слотов."""
    total_price = round(sum(t.price or 0.0 for t in chosen_tariffs), 2)
    free_tariff_count = sum(1 for t in chosen_tariffs if (t.price or 0.0) == 0.0)
    return EvaluatedCombo(
        candidates=combo,
        chosen_tariffs=tuple(chosen_tariffs),
        total_price=total_price,
        free_tariff_count=free_tariff_count,
        combo_score=sum(c.rrf_score for c in combo),
        is_over_budget_tolerance=total_price > budget_max,
        roles_strictly_matched=strict_roles_ok,
        has_date_conflict=date_conflict,
        matched_speaker_count=sum(1 for t in chosen_tariffs if t.participation_role == "speaker"),
    )


def _match_tariffs_for_speaker_set(
    combo: tuple[ScoredEventCandidate, ...],
    speaker_set: set[int],
    default_role: ParticipationRole,
    allow_role_fallback: bool,
) -> tuple[list[TariffOptionOut], bool] | None:
    """Подбирает тарифы для заданного распределения спикерских слотов внутри комбинации."""
    chosen_tariffs: list[TariffOptionOut] = []
    strict_roles_ok = True
    for idx, cand in enumerate(combo):
        desired_role: ParticipationRole = "speaker" if idx in speaker_set else default_role
        t, is_strict = pick_best_tariff_for_role(cand.priced_tariffs, desired_role, allow_role_fallback)
        if t is None:
            return None
        strict_roles_ok = strict_roles_ok and is_strict
        chosen_tariffs.append(t)
    return chosen_tariffs, strict_roles_ok


def evaluate_candidate_tuple(
    combo: tuple[ScoredEventCandidate, ...],
    min_speaker_events: int,
    required_roles: Sequence[str],
    budget_max: float,
    check_dates: bool = True,
    allow_role_fallback: bool = False,
) -> list[EvaluatedCombo]:
    """
    Для выбранной комбинации из K мероприятий перебирает распределение спикерских/спонсорских
    и посетительских слотов и возвращает валидные оцененные комбинации.
    Если комбинация размера K меньше запрошенного min_speaker_events, комбинация отклоняется.
    """
    date_conflict = has_offline_date_conflict(combo)
    if check_dates and date_conflict:
        return []

    k = len(combo)
    s_needed = 1 if list(required_roles) == ["speaker"] and min_speaker_events == 0 else max(0, min_speaker_events)
    if s_needed > k:
        return []

    other_roles: list[ParticipationRole] = [cast(ParticipationRole, r) for r in required_roles if r != "speaker"]
    if not other_roles:
        other_roles = ["delegate"]

    valid_evaluations: list[EvaluatedCombo] = []
    for speaker_indices in itertools.combinations(range(k), s_needed):
        spk_set = set(speaker_indices)
        remaining_indices = [i for i in range(k) if i not in spk_set]

        if not remaining_indices:
            matched = _match_tariffs_for_speaker_set(combo, spk_set, other_roles[0], allow_role_fallback)
            if matched is not None:
                m_tariffs, m_strict = matched
                valid_evaluations.append(
                    _build_evaluated_combo(combo, m_tariffs, budget_max, m_strict, date_conflict)
                )
            continue

        for role_assignment in itertools.product(other_roles, repeat=len(remaining_indices)):
            # Если слотов достаточно для всех запрошенных не-спикерских ролей, требуем их полного покрытия
            if len(remaining_indices) >= len(other_roles) and any(r not in role_assignment for r in other_roles):
                continue

            chosen_tariffs: list[TariffOptionOut] = []
            strict_roles_ok = True
            matched_all = True
            role_map = dict(zip(remaining_indices, role_assignment))
            for idx, cand in enumerate(combo):
                desired_role: ParticipationRole = "speaker" if idx in spk_set else role_map[idx]
                t, is_strict = pick_best_tariff_for_role(cand.priced_tariffs, desired_role, allow_role_fallback)
                if t is None:
                    matched_all = False
                    break
                strict_roles_ok = strict_roles_ok and is_strict
                chosen_tariffs.append(t)
            if matched_all:
                valid_evaluations.append(
                    _build_evaluated_combo(combo, chosen_tariffs, budget_max, strict_roles_ok, date_conflict)
                )
    return valid_evaluations


def _collect_valid_combos(
    priced_pool: list[ScoredEventCandidate],
    profile: ClientQueryExtracted,
    target_k: int,
) -> tuple[dict[int, list[EvaluatedCombo]], dict[int, list[EvaluatedCombo]]]:
    """
    Перебирает комбинации без календарных коллизий (check_dates=True) от target_k вниз до 1
    и раскладывает их в строгие (<= budget) и допустимые с отклонением до +10% (<= budget * 1.10).
    Останавливается на максимальном размере K, для которого найдена хотя бы одна валидная комбинация.
    """
    budget = profile.total_budget_max
    max_tolerance_budget = budget * 1.10
    strict_by_k: dict[int, list[EvaluatedCombo]] = defaultdict(list)
    tolerance_by_k: dict[int, list[EvaluatedCombo]] = defaultdict(list)
    req_roles = list(profile.required_roles)

    for k in range(target_k, 0, -1):
        for combo_tuple in itertools.combinations(priced_pool, k):
            evals = evaluate_candidate_tuple(
                combo=combo_tuple,
                min_speaker_events=profile.min_speaker_events,
                required_roles=req_roles,
                budget_max=budget,
                check_dates=True,
                allow_role_fallback=False,
            )
            if not evals:
                evals = evaluate_candidate_tuple(
                    combo=combo_tuple,
                    min_speaker_events=profile.min_speaker_events,
                    required_roles=req_roles,
                    budget_max=budget,
                    check_dates=True,
                    allow_role_fallback=True,
                )
            for ev_combo in evals:
                if ev_combo.total_price <= budget:
                    strict_by_k[k].append(ev_combo)
                elif ev_combo.total_price <= max_tolerance_budget:
                    tolerance_by_k[k].append(ev_combo)

        if strict_by_k[k] or tolerance_by_k[k]:
            break

    return strict_by_k, tolerance_by_k


def _primary_priority_key(x: EvaluatedCombo) -> tuple[bool, int, bool, int, bool, float, float]:
    """
    Ключ приоритета базового пакета (детерминированное правило для 0 ₽):
    1. Полностью платные комбинации (free_tariff_count == 0) строго выше комбинаций с 0 ₽;
    2. При нехватке платных — минимум бесплатных слотов (напр., 2 платных + 1 бесплатное > 1 + 2);
    3. Строгое соблюдение ролей;
    4. Закрытие спикерских слотов;
    5. Отсутствие очных календарных коллизий;
    6. Максимальная RRF + доменная релевантность;
    7. При прочих равных — экономичнее.
    """
    return (
        x.free_tariff_count == 0,
        -x.free_tariff_count,
        x.roles_strictly_matched,
        x.matched_speaker_count,
        not x.has_date_conflict,
        round(x.combo_score, 6),
        -x.total_price,
    )


def _select_priced_pool(
    candidates: list[ScoredEventCandidate],
    target_k: int,
    max_pool_size: int = 15,
) -> list[ScoredEventCandidate]:
    """
    Формирует пул кандидатов с известными ценами для комбинаторного перебора (<= 15 событий),
    гарантируя, что бесплатные (0 ₽) события не вытесняют платные (> 0 ₽) из окна перебора.
    """
    all_priced = [c for c in candidates if any(t.price is not None for t in c.priced_tariffs)]
    if len(all_priced) <= max_pool_size:
        return all_priced

    paid_capable: list[ScoredEventCandidate] = []
    free_only: list[ScoredEventCandidate] = []
    for cand in all_priced:
        if any((t.price or 0.0) > 0.0 for t in cand.priced_tariffs):
            paid_capable.append(cand)
        else:
            free_only.append(cand)

    free_reserve = min(len(free_only), target_k)
    paid_limit = max(max_pool_size - free_reserve, 0)
    selected: list[ScoredEventCandidate] = list(paid_capable[:paid_limit])
    selected.extend(free_only[: max_pool_size - len(selected)])
    if len(selected) < max_pool_size:
        selected_ids = {c.event.id for c in selected}
        for cand in paid_capable:
            if cand.event.id not in selected_ids and len(selected) < max_pool_size:
                selected.append(cand)
                selected_ids.add(cand.event.id)

    selected.sort(key=lambda c: c.rrf_score, reverse=True)
    return selected


def _pick_alternative_tariff(
    cand: ScoredEventCandidate,
    profile: ClientQueryExtracted,
) -> TariffOptionOut | None:
    """
    Выбирает оптимальный тариф с известной ценой для мероприятия из блока дополнительных предложений:
    1) при min_speaker_events > 0 — тариф speaker <= budget * 1.10;
    2) иначе — первый доступный тариф из required_roles (предпочтительно <= budget * 1.10);
    3) иначе — самый доступный тариф из priced_tariffs.
    """
    priced = [t for t in cand.priced_tariffs if t.price is not None]
    if not priced:
        return None

    max_allowed = profile.total_budget_max * 1.10
    if profile.min_speaker_events > 0:
        speaker_affordable = [
            t for t in priced
            if t.participation_role == "speaker" and (t.price or 0.0) <= max_allowed
        ]
        if speaker_affordable:
            return min(speaker_affordable, key=_tariff_sort_key)

    for role in profile.required_roles:
        role_affordable = [
            t for t in priced
            if t.participation_role == role and (t.price or 0.0) <= max_allowed
        ]
        if role_affordable:
            return min(role_affordable, key=_tariff_sort_key)

    for role in profile.required_roles:
        role_any = [t for t in priced if t.participation_role == role]
        if role_any:
            return min(role_any, key=_tariff_sort_key)

    return min(priced, key=_tariff_sort_key)


def _select_alternative_pairs(
    candidates: list[ScoredEventCandidate],
    profile: ClientQueryExtracted,
    excluded_event_ids: set[int],
    limit: int = 8,
) -> list[tuple[ScoredEventCandidate, TariffOptionOut]]:
    """
    Формирует до 8 дополнительных предложений (топ-платные замены + релевантные бесплатные 0 ₽ события),
    исключая события, уже вошедшие в базовый пакет.
    """
    paid_pairs: list[tuple[ScoredEventCandidate, TariffOptionOut]] = []
    free_pairs: list[tuple[ScoredEventCandidate, TariffOptionOut]] = []

    for cand in candidates:
        if cand.event.id in excluded_event_ids:
            continue
        chosen = _pick_alternative_tariff(cand, profile)
        if chosen is None:
            continue
        if (chosen.price or 0.0) > 0.0:
            paid_pairs.append((cand, chosen))
        else:
            free_pairs.append((cand, chosen))

    paid_pairs.sort(key=lambda pair: pair[0].rrf_score, reverse=True)
    free_pairs.sort(key=lambda pair: pair[0].rrf_score, reverse=True)

    if len(paid_pairs) + len(free_pairs) <= limit:
        return [*paid_pairs, *free_pairs]

    free_quota = min(len(free_pairs), 3)
    paid_selected = paid_pairs[: limit - free_quota]
    free_selected = free_pairs[: limit - len(paid_selected)]
    return [*paid_selected, *free_selected]


def build_bundles(
    candidates: list[ScoredEventCandidate],
    profile: ClientQueryExtracted,
) -> tuple[EvaluatedCombo | None, list[tuple[ScoredEventCandidate, TariffOptionOut]]]:
    """
    Комбинаторный сборщик 1 оптимального базового пакета (primary_bundle)
    и пула дополнительных предложений (alternative_items, до 8 шт.).
    Строго работает только с известными ценами (price is not None), соблюдает отсутствие очных
    календарных коллизий, правило бюджета (+10% только при отсутствии строгих в бюджете)
    и приоритет платных (> 0 ₽) тарифов над бесплатными (0 ₽) с добором 0 ₽ при нехватке платных.
    """
    priced_pool = _select_priced_pool(candidates, profile.target_events_count)
    if not priced_pool:
        return None, []

    target_k = min(profile.target_events_count, len(priced_pool))
    strict_by_k, tolerance_by_k = _collect_valid_combos(priced_pool, profile, target_k)

    primary_combo: EvaluatedCombo | None = None
    for k in range(target_k, 0, -1):
        if strict_by_k[k]:
            strict_by_k[k].sort(key=_primary_priority_key, reverse=True)
            primary_combo = strict_by_k[k][0]
            break
        if tolerance_by_k[k]:
            tolerance_by_k[k].sort(key=_primary_priority_key, reverse=True)
            primary_combo = tolerance_by_k[k][0]
            break

    excluded_ids = {c.event.id for c in primary_combo.candidates} if primary_combo is not None else set()
    alternative_pairs = _select_alternative_pairs(candidates, profile, excluded_ids, limit=8)
    return primary_combo, alternative_pairs
