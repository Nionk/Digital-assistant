import asyncio

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.models import Client, Selection, SelectionItem
from app.schemas.manager import (
    BundleEventItemOut,
    ClientQueryExtracted,
    MatchRequestIn,
    MatchResponseOut,
    PrimaryBundleOut,
    TariffOptionOut,
)
from app.services.matcher.types import (
    EvaluatedCombo,
    ScoredEventCandidate,
    _normalize_data_status,
    _normalize_event_format,
)


def _format_events_count_word(count: int) -> str:
    """Склоняет слово 'мероприятие' для заголовка пакета."""
    mod100 = count % 100
    mod10 = count % 10
    if 11 <= mod100 <= 14:
        return "мероприятий"
    if mod10 == 1:
        return "мероприятие"
    if 2 <= mod10 <= 4:
        return "мероприятия"
    return "мероприятий"


def _to_bundle_event_item(
    cand: ScoredEventCandidate,
    recommended_tariff: TariffOptionOut,
    rationale: str,
) -> BundleEventItemOut:
    """Собирает выходную карточку BundleEventItemOut со строгой нормализацией типов и только известными ценами."""
    ev = cand.event
    primary_url = str(ev.source_urls[0]) if (ev.source_urls and len(ev.source_urls) > 0) else None
    priced_available = [t for t in cand.priced_tariffs if t.price is not None]
    return BundleEventItemOut(
        event_id=ev.id,
        canonical_title=ev.canonical_title,
        event_format=_normalize_event_format(ev.event_format),
        city=ev.city,
        is_online=bool(ev.is_online),
        venue=ev.venue,
        start_date=ev.start_date,
        end_date=ev.end_date,
        themes=list(ev.themes or []),
        recommended_tariff=recommended_tariff,
        available_tariffs=priced_available,
        ai_rationale=rationale,
        website_url=primary_url,
        data_status=_normalize_data_status(ev.data_status),
        missing_data_warnings=list(ev.missing_data_warnings or []),
    )


def _format_primary_bundle_out(
    primary_combo: EvaluatedCombo | None,
    rationales_map: dict[int, str],
) -> PrimaryBundleOut | None:
    """Преобразует оцененную комбинацию EvaluatedCombo в выходную схему PrimaryBundleOut."""
    if primary_combo is None:
        return None

    items_out = [
        _to_bundle_event_item(
            cand=cand,
            recommended_tariff=tar,
            rationale=rationales_map.get(cand.event.id, ""),
        )
        for cand, tar in zip(primary_combo.candidates, primary_combo.chosen_tariffs)
    ]
    count = len(items_out)
    word = _format_events_count_word(count)
    title = (
        f"Рекомендованный пакет ({count} {word}, требует согласования бюджета)"
        if primary_combo.is_over_budget_tolerance
        else f"Рекомендованный пакет ({count} {word})"
    )
    return PrimaryBundleOut(
        bundle_title=title,
        items=items_out,
        total_price=primary_combo.total_price,
        is_over_budget_tolerance=primary_combo.is_over_budget_tolerance,
    )


async def _persist_draft_selection(
    session: AsyncSession,
    client_id: int,
    pitch_text: str,
    budget_limit: float,
    primary_bundle_out: PrimaryBundleOut | None,
    alternative_items_out: list[BundleEventItemOut],
) -> int:
    """
    Удаляет устаревшие черновики клиента и атомарно сохраняет новый черновик подборки:
    - primary_bundle.items -> bundle_group = 1
    - alternative_items -> bundle_group = 2
    """
    await session.execute(
        delete(Selection).where(
            Selection.client_id == client_id,
            Selection.status == "draft",
        )
    )
    new_selection = Selection(
        client_id=client_id,
        status="draft",
        generated_pitch_text=pitch_text,
        total_budget_limit=budget_limit,
    )
    session.add(new_selection)
    await session.flush()
    selection_id = new_selection.id

    if primary_bundle_out is not None:
        for item in primary_bundle_out.items:
            session.add(
                SelectionItem(
                    selection_id=selection_id,
                    event_id=item.event_id,
                    recommended_tariff_id=item.recommended_tariff.tariff_id,
                    bundle_group=1,
                    ai_rationale=item.ai_rationale,
                    client_reaction="pending",
                )
            )
    for item in alternative_items_out:
        session.add(
            SelectionItem(
                selection_id=selection_id,
                event_id=item.event_id,
                recommended_tariff_id=item.recommended_tariff.tariff_id,
                bundle_group=2,
                ai_rationale=item.ai_rationale,
                client_reaction="pending",
            )
        )
    await session.commit()
    return selection_id


async def _load_and_update_client_profile(
    session: AsyncSession,
    client_id: int,
    payload: MatchRequestIn,
) -> tuple[Client, ClientQueryExtracted]:
    """Загружает клиента из БД и обновляет его сохраненный NER-профиль."""
    import app.services.matcher as matcher_pkg

    client_res = await session.execute(select(Client).where(Client.id == client_id))
    client_obj = client_res.scalar_one_or_none()
    if client_obj is None:
        raise LookupError(f"Клиент с ID={client_id} не найден")

    if payload.override_profile is not None:
        extracted_profile = payload.override_profile
        extracted_profile.profile_source = "manual"
    else:
        extracted_profile = await matcher_pkg.extract_client_profile(payload.raw_manager_notes)

    client_obj.raw_manager_notes = payload.raw_manager_notes
    client_obj.extracted_profile = extracted_profile.model_dump(mode="json")
    return client_obj, extracted_profile


async def run_client_matching_pipeline(
    session: AsyncSession,
    client_id: int,
    payload: MatchRequestIn,
) -> MatchResponseOut:
    """
    Полный цикл подбора базового пакета и дополнительных предложений + сохранение черновика в БД.
    Выбрасывает LookupError, если клиент с указанным client_id отсутствует в БД.
    """
    import app.services.matcher as matcher_pkg

    client_obj, extracted_profile = await _load_and_update_client_profile(session, client_id, payload)
    candidates = await matcher_pkg.get_scored_candidates(
        session, extracted_profile, matcher_pkg.today_local()
    )
    primary_combo, alternative_pairs = await asyncio.to_thread(
        matcher_pkg.build_bundles, candidates, extracted_profile
    )

    rationales_map, pitch_text = await matcher_pkg.generate_pitch_and_rationales(
        client_name=client_obj.company_name,
        raw_notes=payload.raw_manager_notes,
        profile=extracted_profile,
        primary_combo=primary_combo,
        alternative_pairs=alternative_pairs,
    )
    primary_bundle_out = _format_primary_bundle_out(primary_combo, rationales_map)
    alternative_items_out = [
        _to_bundle_event_item(cand, tar, rationales_map.get(cand.event.id, ""))
        for cand, tar in alternative_pairs
    ]
    selection_id = await _persist_draft_selection(
        session,
        client_obj.id,
        pitch_text,
        extracted_profile.total_budget_max,
        primary_bundle_out,
        alternative_items_out,
    )

    return MatchResponseOut(
        selection_id=selection_id,
        client_id=client_id,
        extracted_profile=extracted_profile,
        primary_bundle=primary_bundle_out,
        alternative_items=alternative_items_out,
        generated_pitch_text=pitch_text,
    )
