import datetime
import logging
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

import httpx
from openai import APIError
from pydantic import ValidationError
from sqlalchemy import delete, exists, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import noload

from app.core.constants import normalize_city
from app.models.models import (
    ChatMessage,
    Client,
    Event,
    EventDocument,
    EventTariff,
    Selection,
    SelectionItem,
)
from app.schemas.manager import (
    BundleEventItemOut,
    CatalogEventItemOut,
    ClientCreateIn,
    ClientQueryExtracted,
    ClientSummaryOut,
    ClientUpdateIn,
    ClientWorkspaceOut,
    EventCreateManualIn,
    EventDetailOut,
    EventDocumentOut,
    EventTariffWriteIn,
    EventUpdateIn,
    GeneratePitchIn,
    GeneratePitchOut,
    ManagerDashboardOut,
    ManagerEventsCatalogOut,
    ManagerReplyIn,
    ManagerReplyOut,
    PrimaryBundleOut,
    PublishSelectionIn,
    PublishSelectionOut,
    SelectedEventTariffPairIn,
    SelectionActivityOut,
    SelectionItemReactionActivity,
    SelectionQuestionActivity,
    SelectionResolvedQuestionActivity,
    SelectionResolvedReplyOut,
    TariffOptionOut,
    WorkspaceSelectionOut,
)
from app.services.ai_client import get_embedding
from app.services.matcher import (
    EvaluatedCombo,
    ScoredEventCandidate,
    build_tariff_option,
    generate_live_pitch_text,
    has_offline_date_conflict,
)
from app.services.rag import invalidate_rag_cache
from app.services.scraper.ingestion import _sync_event_chunks

logger = logging.getLogger(__name__)

ManagerEventFormat = Literal[
    "roundtable", "business_breakfast", "forum", "conference", "session"
]
SelectionStatusLiteral = Literal["draft", "published"]
EventDataStatusLiteral = Literal["ready", "needs_enrichment", "archived"]

_COMPLETENESS_GATE_WARNING_CODES: frozenset[str] = frozenset(
    {
        "no_tariffs_extracted",
        "no_priced_tariffs",
        "missing_city_for_offline_event",
        "summary_too_short",
        "regulation_markdown_too_short",
    }
)
_MANUAL_TARIFF_CLEARED_WARNINGS: frozenset[str] = frozenset(
    {
        "suspicious_low_tariff_price",
        "suspicious_year_as_price",
    }
)


def evaluate_event_completeness(
    *,
    summary: str | None,
    regulation_md: str | None,
    tariffs: Sequence[EventTariff | TariffOptionOut],
    is_online: bool,
    city: str | None,
    venue: str | None,
    themes: Sequence[str] | None,
    source_urls: Sequence[str] | None,
    extra_warnings: Sequence[str] = (),
) -> tuple[Literal["ready", "needs_enrichment"], list[str], int, list[str]]:
    """
    Единый детерминированный калькулятор полноты карточки мероприятия (0..7 незаполненных полей).
    Возвращает кортеж (data_status, warnings, missing_fields_count, missing_fields_labels).
    """
    gate_failures: list[str] = []
    missing_labels: list[str] = []

    has_any_tariffs = len(tariffs) > 0
    has_priced_tariffs = any(
        (t.base_price if isinstance(t, EventTariff) else t.price) is not None
        for t in tariffs
    )
    if not has_priced_tariffs:
        gate_failures.append("no_tariffs_extracted" if not has_any_tariffs else "no_priced_tariffs")
        missing_labels.append("Нет тарифов с известной стоимостью")

    if not is_online and not (city and city.strip()):
        gate_failures.append("missing_city_for_offline_event")
        missing_labels.append("Не указан город проведения")

    if len((summary or "").strip()) < 250:
        gate_failures.append("summary_too_short")
        missing_labels.append("Неполное описание концепции")

    if len((regulation_md or "").strip()) < 600:
        gate_failures.append("regulation_markdown_too_short")
        missing_labels.append("Недостаточно подробный регламент")

    if not is_online and not (venue and venue.strip()):
        missing_labels.append("Не указана площадка / адрес")

    if not [t for t in (themes or []) if str(t).strip()]:
        missing_labels.append("Не указаны отраслевые тематики")

    if not [u for u in (source_urls or []) if str(u).strip()]:
        missing_labels.append("Нет ссылки на первоисточник")

    preserved_extra = [
        w
        for w in extra_warnings
        if w and w not in _COMPLETENESS_GATE_WARNING_CODES
    ]
    warnings = list(dict.fromkeys([*preserved_extra, *gate_failures]))
    data_status: Literal["ready", "needs_enrichment"] = (
        "needs_enrichment" if gate_failures else "ready"
    )
    return data_status, warnings, len(missing_labels), missing_labels


class WorkspaceNotFoundError(LookupError):
    """Запрошенная сущность не найдена или недоступна текущему менеджеру (HTTP 404)."""


class WorkspaceValidationError(ValueError):
    """Нарушение бизнес-ограничений при работе с подборкой или тарифами (HTTP 400)."""


def normalize_data_status(st: str | None) -> EventDataStatusLiteral:
    """Нормализует статус готовности карточки мероприятия к допустимому Literal-значению."""
    if st == "needs_enrichment":
        return "needs_enrichment"
    if st == "archived":
        return "archived"
    return "ready"


def normalize_event_format(fmt: str | None) -> ManagerEventFormat:
    """Нормализует формат мероприятия к допустимому Literal-значению кабинета менеджера."""
    if fmt == "roundtable":
        return "roundtable"
    if fmt == "business_breakfast":
        return "business_breakfast"
    if fmt == "forum":
        return "forum"
    if fmt == "session":
        return "session"
    return "conference"


def normalize_selection_status(st: str | None) -> SelectionStatusLiteral | None:
    """Нормализует статус подборки к 'draft' | 'published' или None."""
    if st == "draft":
        return "draft"
    if st == "published":
        return "published"
    return None


def _format_iso_ts(dt: object) -> str | None:
    """Преобразует дату/время ORM в ISO-строку или None."""
    if dt is None:
        return None
    if isinstance(dt, datetime.datetime):
        return dt.isoformat()
    return str(dt)


def _build_client_summary(
    client: Client,
    latest_sel: Selection | None,
) -> ClientSummaryOut:
    """Собирает сводную карточку клиента из ORM-моделей Client и Selection."""
    sel_status: SelectionStatusLiteral | None = None
    sel_token = None
    if latest_sel is not None:
        sel_status = normalize_selection_status(latest_sel.status)
        if latest_sel.status == "published":
            sel_token = latest_sel.magic_token

    return ClientSummaryOut(
        id=client.id,
        company_name=client.company_name,
        contact_person=client.contact_person,
        raw_manager_notes=client.raw_manager_notes,
        is_active=bool(client.is_active),
        latest_selection_id=latest_sel.id if latest_sel else None,
        latest_selection_status=sel_status,
        magic_token=sel_token,
    )


def _parse_extracted_profile(raw_profile: object) -> ClientQueryExtracted | None:
    """Безопасно валидирует JSONB extracted_profile клиента без падения при устаревших/пустых данных."""
    if not isinstance(raw_profile, dict) or not raw_profile:
        return None
    try:
        return ClientQueryExtracted.model_validate(raw_profile)
    except ValidationError:
        logger.warning("Поврежденный extracted_profile в БД; возвращается None.", exc_info=True)
        return None


async def verify_client_owned_by_manager(
    db: AsyncSession,
    client_id: int,
    manager_id: int,
) -> Client:
    """Проверяет существование клиента и его принадлежность текущему менеджеру (защита от IDOR)."""
    client = await db.get(Client, client_id)
    if client is None or client.manager_id != manager_id:
        raise WorkspaceNotFoundError(
            f"Клиент с ID={client_id} не найден или закреплен за другим менеджером."
        )
    return client


async def _get_owned_selection(
    db: AsyncSession,
    selection_id: int,
    manager_id: int,
    *,
    use_select_stmt: bool = False,
) -> Selection:
    """Загружает подборку и проверяет, что её клиент закреплен за текущим менеджером (защита от IDOR)."""
    if use_select_stmt:
        result = await db.execute(select(Selection).where(Selection.id == selection_id))
        selection = result.scalar_one_or_none()
    else:
        selection = await db.get(Selection, selection_id)

    if selection is None:
        raise WorkspaceNotFoundError("Подборка не найдена")

    await verify_client_owned_by_manager(db, selection.client_id, manager_id)
    return selection


async def list_manager_clients_dashboard(
    db: AsyncSession,
    manager_id: int,
    *,
    include_archived: bool = False,
) -> ManagerDashboardOut:
    """Загружает закрепленных за менеджером клиентов со статусами их последних подборок."""
    clients_out: list[ClientSummaryOut] = []

    clients_stmt = select(Client).where(Client.manager_id == manager_id)
    if not include_archived:
        clients_stmt = clients_stmt.where(Client.is_active.is_(True))
    clients_stmt = clients_stmt.order_by(Client.id.asc())

    clients_res = await db.execute(clients_stmt)
    db_clients = clients_res.scalars().all()

    client_ids = [c.id for c in db_clients]
    latest_sel_by_client: dict[int, Selection] = {}
    if client_ids:
        sels_stmt = (
            select(Selection)
            .options(noload("*"))
            .where(Selection.client_id.in_(client_ids))
            .order_by(Selection.created_at.desc(), Selection.id.desc())
        )
        sels_res = await db.execute(sels_stmt)
        for sel in sels_res.scalars().all():
            if sel.client_id not in latest_sel_by_client:
                latest_sel_by_client[sel.client_id] = sel

    for c in db_clients:
        clients_out.append(_build_client_summary(c, latest_sel_by_client.get(c.id)))

    return ManagerDashboardOut(clients=clients_out)


async def create_manager_client(
    db: AsyncSession,
    manager_id: int,
    payload: ClientCreateIn,
) -> ClientSummaryOut:
    """Создает нового клиента, закрепляя его за текущим менеджером."""
    client = Client(
        manager_id=manager_id,
        company_name=payload.company_name,
        contact_person=payload.contact_person,
        raw_manager_notes=payload.raw_manager_notes or "",
        extracted_profile={},
        is_active=True,
    )
    db.add(client)
    await db.commit()
    await db.refresh(client)
    return _build_client_summary(client, None)


async def update_manager_client(
    db: AsyncSession,
    client_id: int,
    manager_id: int,
    payload: ClientUpdateIn,
) -> ClientSummaryOut:
    """Обновляет поля клиента или выполняет мягкую архивацию/восстановление (is_active)."""
    client = await verify_client_owned_by_manager(db, client_id, manager_id)

    fields_set = payload.model_fields_set
    if "company_name" in fields_set and payload.company_name is not None:
        client.company_name = payload.company_name
    if "contact_person" in fields_set:
        client.contact_person = payload.contact_person
    if "raw_manager_notes" in fields_set:
        client.raw_manager_notes = payload.raw_manager_notes or ""
    if "is_active" in fields_set and payload.is_active is not None:
        client.is_active = payload.is_active

    await db.commit()
    await db.refresh(client)

    sel_stmt = (
        select(Selection)
        .options(noload("*"))
        .where(Selection.client_id == client.id)
        .order_by(Selection.created_at.desc(), Selection.id.desc())
        .limit(1)
    )
    latest_sel = (await db.execute(sel_stmt)).scalar_one_or_none()
    return _build_client_summary(client, latest_sel)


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


def _resolve_workspace_item_tariffs(
    item: SelectionItem,
    event_tariffs: list[TariffOptionOut],
) -> tuple[TariffOptionOut, list[TariffOptionOut]]:
    """
    Подбирает recommended_tariff и available_tariffs (только с известной ценой) для сохраненной позиции подборки.
    Гарантирует отсутствие 500 при изменении/удалении тарифов или архивации события.
    """
    priced_available = [t for t in event_tariffs if t.price is not None]
    recommended: TariffOptionOut | None = None

    if item.recommended_tariff_id is not None:
        recommended = next(
            (t for t in priced_available if t.tariff_id == item.recommended_tariff_id),
            None,
        )
        if recommended is None:
            recommended = next(
                (t for t in event_tariffs if t.tariff_id == item.recommended_tariff_id),
                None,
            )

    if recommended is None and priced_available:
        low_rationale = (item.ai_rationale or "").lower()
        if "спикер" in low_rationale or "выступлен" in low_rationale:
            recommended = next(
                (t for t in priced_available if t.participation_role == "speaker"),
                None,
            )
        if recommended is None:
            recommended = min(priced_available, key=lambda t: float(t.price or 0.0))

    if recommended is None and event_tariffs:
        recommended = event_tariffs[0]

    if recommended is None:
        fallback = TariffOptionOut(
            tariff_id=0,
            tariff_name="Тариф уточняется (архивирован или обновлен)",
            participation_role="delegate",
            price=None,
            is_vat_included=True,
            included_benefits="Тарифы мероприятия были изменены в каталоге.",
        )
        return fallback, [fallback]

    available_out = priced_available if priced_available else [recommended]
    if recommended.tariff_id not in {t.tariff_id for t in available_out}:
        available_out = [recommended, *available_out]
    return recommended, available_out


async def get_client_workspace(
    db: AsyncSession,
    client_id: int,
    manager_id: int,
) -> ClientWorkspaceOut:
    """
    Возвращает серверное состояние рабочего пространства клиента: профиль и последнюю подборку
    (draft или published) с восстановленным базовым пакетом (bundle_group=1) и альтернативами (bundle_group=2).
    """
    client = await verify_client_owned_by_manager(db, client_id, manager_id)
    extracted_profile = _parse_extracted_profile(client.extracted_profile)

    sel_stmt = (
        select(Selection)
        .options(noload("*"))
        .where(
            Selection.client_id == client.id,
            Selection.status.in_(("draft", "published")),
            exists(select(1).where(SelectionItem.selection_id == Selection.id)),
        )
        .order_by(Selection.created_at.desc(), Selection.id.desc())
        .limit(1)
    )
    target_selection = (await db.execute(sel_stmt)).scalar_one_or_none()
    if target_selection is None:
        return ClientWorkspaceOut(
            client_id=client.id,
            company_name=client.company_name,
            contact_person=client.contact_person,
            raw_manager_notes=client.raw_manager_notes,
            is_active=bool(client.is_active),
            extracted_profile=extracted_profile,
            selection=None,
        )

    items_stmt = (
        select(SelectionItem)
        .options(noload("*"))
        .where(SelectionItem.selection_id == target_selection.id)
        .order_by(SelectionItem.bundle_group.asc(), SelectionItem.id.asc())
    )
    sel_items = (await db.execute(items_stmt)).scalars().all()

    event_ids = sorted({it.event_id for it in sel_items})
    events_by_id: dict[int, Event] = {}
    tariffs_by_event: dict[int, list[TariffOptionOut]] = defaultdict(list)

    if event_ids:
        ev_res = await db.execute(
            select(Event).options(noload("*")).where(Event.id.in_(event_ids))
        )
        events_by_id = {e.id: e for e in ev_res.scalars().all()}

        tar_res = await db.execute(
            select(EventTariff)
            .where(EventTariff.event_id.in_(event_ids))
            .order_by(EventTariff.id.asc())
        )
        for t_orm in tar_res.scalars().all():
            tariffs_by_event[t_orm.event_id].append(build_tariff_option(t_orm))

    grouped_items: dict[int, list[BundleEventItemOut]] = defaultdict(list)
    for item in sel_items:
        ev = events_by_id.get(item.event_id)
        if ev is None:
            continue
        recommended, available = _resolve_workspace_item_tariffs(
            item, tariffs_by_event.get(ev.id, [])
        )
        primary_url = (
            str(ev.source_urls[0]) if (ev.source_urls and len(ev.source_urls) > 0) else None
        )
        ev_status: EventDataStatusLiteral = (
            "archived"
            if (not ev.is_active or ev.data_status == "archived")
            else normalize_data_status(ev.data_status)
        )
        group_num = 2 if item.bundle_group == 2 else 1
        grouped_items[group_num].append(
            BundleEventItemOut(
                event_id=ev.id,
                canonical_title=ev.canonical_title,
                event_format=normalize_event_format(ev.event_format),
                city=ev.city,
                is_online=bool(ev.is_online),
                venue=ev.venue,
                start_date=ev.start_date,
                end_date=ev.end_date,
                themes=list(ev.themes or []),
                recommended_tariff=recommended,
                available_tariffs=available,
                ai_rationale=item.ai_rationale or "",
                website_url=primary_url,
                data_status=ev_status,
                missing_data_warnings=list(ev.missing_data_warnings or []),
            )
        )

    sel_status = normalize_selection_status(target_selection.status) or "draft"
    budget_limit = (
        extracted_profile.total_budget_max
        if extracted_profile is not None
        else float(target_selection.total_budget_limit or 0.0)
    )

    primary_items = grouped_items.get(1, [])
    alternative_items = grouped_items.get(2, [])

    primary_bundle_out: PrimaryBundleOut | None = None
    if primary_items:
        total_price = round(sum(it.recommended_tariff.price or 0.0 for it in primary_items), 2)
        is_over = budget_limit > 0 and total_price > budget_limit
        count = len(primary_items)
        word = _format_events_count_word(count)
        bundle_title = (
            f"Утвержденный пакет ({count} {word})"
            if sel_status == "published"
            else (
                f"Рекомендованный пакет ({count} {word}, требует согласования бюджета)"
                if is_over
                else f"Рекомендованный пакет ({count} {word})"
            )
        )
        primary_bundle_out = PrimaryBundleOut(
            bundle_title=bundle_title,
            items=primary_items,
            total_price=total_price,
            is_over_budget_tolerance=is_over,
        )

    selection_out: WorkspaceSelectionOut | None = None
    if primary_bundle_out is not None or alternative_items:
        selection_out = WorkspaceSelectionOut(
            selection_id=target_selection.id,
            status=sel_status,
            magic_token=target_selection.magic_token if sel_status == "published" else None,
            total_budget_limit=float(target_selection.total_budget_limit or 0.0),
            primary_bundle=primary_bundle_out,
            alternative_items=alternative_items,
            generated_pitch_text=target_selection.generated_pitch_text or "",
        )

    return ClientWorkspaceOut(
        client_id=client.id,
        company_name=client.company_name,
        contact_person=client.contact_person,
        raw_manager_notes=client.raw_manager_notes,
        is_active=bool(client.is_active),
        extracted_profile=extracted_profile,
        selection=selection_out,
    )


async def _load_and_validate_selected_pairs(
    db: AsyncSession,
    final_items: list[SelectedEventTariffPairIn],
) -> list[tuple[Event, EventTariff, str | None]]:
    """Батчем (2 запроса без N+1) загружает и проверяет связки (event_id, tariff_id)."""
    event_ids = {item_in.event_id for item_in in final_items}
    tariff_ids = {item_in.tariff_id for item_in in final_items}

    events_res = await db.execute(select(Event).where(Event.id.in_(event_ids)))
    events_by_id = {e.id: e for e in events_res.scalars().all()}

    tariffs_res = await db.execute(select(EventTariff).where(EventTariff.id.in_(tariff_ids)))
    tariffs_by_id = {t.id: t for t in tariffs_res.scalars().all()}

    validated: list[tuple[Event, EventTariff, str | None]] = []
    for item_in in final_items:
        event = events_by_id.get(item_in.event_id)
        if not event:
            raise WorkspaceValidationError(f"Мероприятие с ID={item_in.event_id} не найдено")

        tariff = tariffs_by_id.get(item_in.tariff_id)
        if not tariff:
            raise WorkspaceValidationError(f"Тариф с ID={item_in.tariff_id} не найден")

        if tariff.event_id != event.id:
            raise WorkspaceValidationError(
                f"Тариф ID={item_in.tariff_id} не принадлежит мероприятию ID={item_in.event_id}"
            )
        validated.append((event, tariff, item_in.ai_rationale))
    return validated


async def publish_selection_workspace(
    db: AsyncSession,
    selection_id: int,
    manager_id: int,
    payload: PublishSelectionIn,
) -> PublishSelectionOut:
    """
    Атомарно фиксирует утвержденный менеджером пакет (bundle_group=1), блокирует публикацию
    тарифов без известной цены (base_price IS NULL), пересчитывает итоговый бюджет и
    переводит подборку в статус 'published'.
    """
    if not payload.final_items:
        raise WorkspaceValidationError(
            "Список мероприятий для публикации (final_items) не может быть пустым"
        )

    selection = await _get_owned_selection(db, selection_id, manager_id, use_select_stmt=True)

    total_price = 0.0
    validated_pairs: list[tuple[int, int, str | None]] = []

    loaded_pairs = await _load_and_validate_selected_pairs(db, payload.final_items)
    for event, tariff, ai_rationale in loaded_pairs:
        if tariff.base_price is None:
            raise WorkspaceValidationError(
                f"Невозможно опубликовать мероприятие «{event.canonical_title}» с тарифом "
                f"«{tariff.tariff_name}» без известной цены («По запросу»). Укажите точную цену в карточке."
            )
        total_price += float(tariff.base_price)
        validated_pairs.append((event.id, tariff.id, ai_rationale))

    selection.status = "published"
    selection.generated_pitch_text = payload.final_pitch_text
    selection.total_budget_limit = round(total_price, 2)

    await db.execute(delete(SelectionItem).where(SelectionItem.selection_id == selection_id))

    for ev_id, tar_id, rationale in validated_pairs:
        db.add(
            SelectionItem(
                selection_id=selection_id,
                event_id=ev_id,
                recommended_tariff_id=tar_id,
                bundle_group=1,
                ai_rationale=rationale,
                client_reaction="pending",
            )
        )

    await db.commit()
    await db.refresh(selection)

    return PublishSelectionOut(
        selection_id=selection.id,
        status="published",
        magic_token=selection.magic_token,
        public_showcase_url=f"/s/{selection.magic_token}",
        total_package_price=round(total_price, 2),
    )


async def generate_selection_pitch_workspace(
    db: AsyncSession,
    selection_id: int,
    manager_id: int,
    payload: GeneratePitchIn,
) -> GeneratePitchOut:
    """
    Валидирует выбранные пары (event_id, tariff_id) по БД, детерминированно пересчитывает
    итоговую стоимость и календарные накладки в Python, после чего вызывает живую генерацию письма КП.
    """
    selection = await _get_owned_selection(db, selection_id, manager_id, use_select_stmt=True)
    client = await verify_client_owned_by_manager(db, selection.client_id, manager_id)

    loaded_pairs = await _load_and_validate_selected_pairs(db, payload.final_items)

    candidates: list[ScoredEventCandidate] = []
    chosen_tariffs: list[TariffOptionOut] = []
    for event, tariff, _ in loaded_pairs:
        if tariff.base_price is None:
            raise WorkspaceValidationError(
                f"Невозможно сформировать КП для мероприятия «{event.canonical_title}» с тарифом "
                f"«{tariff.tariff_name}» без известной цены («По запросу»)."
            )
        tariff_opt = build_tariff_option(tariff)
        chosen_tariffs.append(tariff_opt)
        candidates.append(
            ScoredEventCandidate(
                event=event,
                rrf_score=0.0,
                all_tariffs=[tariff_opt],
                priced_tariffs=[tariff_opt],
            )
        )

    total_price = round(sum(t.price or 0.0 for t in chosen_tariffs), 2)
    free_tariff_count = sum(1 for t in chosen_tariffs if (t.price or 0.0) == 0.0)
    date_conflict = has_offline_date_conflict(candidates)
    matched_speaker_count = sum(1 for t in chosen_tariffs if t.participation_role == "speaker")

    raw_notes = (
        payload.raw_manager_notes
        if payload.raw_manager_notes is not None
        else client.raw_manager_notes
    ) or ""

    parsed_profile = _parse_extracted_profile(client.extracted_profile)
    fallback_budget = (
        float(selection.total_budget_limit)
        if selection.total_budget_limit and selection.total_budget_limit > 0
        else 300000.0
    )
    budget_max = (
        float(payload.total_budget_max)
        if payload.total_budget_max is not None
        else (parsed_profile.total_budget_max if parsed_profile else fallback_budget)
    )
    if not payload.include_budget_limit:
        budget_is_assumed = True
    elif payload.total_budget_max is not None:
        budget_is_assumed = False
    elif parsed_profile is not None:
        budget_is_assumed = parsed_profile.budget_is_assumed
    else:
        budget_is_assumed = True

    if parsed_profile is not None:
        profile = parsed_profile.model_copy(
            update={
                "total_budget_max": budget_max,
                "budget_is_assumed": budget_is_assumed,
            }
        )
    else:
        profile = ClientQueryExtracted(
            date_from=None,
            date_to=None,
            total_budget_max=budget_max,
            budget_is_assumed=budget_is_assumed,
            semantic_search_query=raw_notes.strip() or "деловые мероприятия",
        )

    combo = EvaluatedCombo(
        candidates=tuple(candidates),
        chosen_tariffs=tuple(chosen_tariffs),
        total_price=total_price,
        free_tariff_count=free_tariff_count,
        combo_score=0.0,
        is_over_budget_tolerance=total_price > budget_max,
        roles_strictly_matched=True,
        has_date_conflict=date_conflict,
        matched_speaker_count=matched_speaker_count,
    )

    pitch_text, used_llm = await generate_live_pitch_text(
        client.company_name,
        raw_notes,
        profile,
        combo,
    )

    if selection.status == "draft":
        selection.generated_pitch_text = pitch_text
        await db.commit()

    return GeneratePitchOut(
        selection_id=selection.id,
        generated_pitch_text=pitch_text,
        used_llm=used_llm,
    )


def _to_event_document_out(doc: EventDocument) -> EventDocumentOut:
    """Преобразует ORM-модель EventDocument в схему EventDocumentOut."""
    return EventDocumentOut(
        id=doc.id,
        original_filename=doc.original_filename,
        file_size_bytes=doc.file_size_bytes,
        created_at=doc.created_at,
        is_file_available=bool(doc.storage_path is not None and doc.file_deleted_at is None),
    )


def _build_catalog_event_item(
    ev: Event,
    tariffs: list[TariffOptionOut],
    documents: list[EventDocumentOut],
) -> CatalogEventItemOut:
    """Собирает карточку CatalogEventItemOut с расчетом полноты (missing_fields_count / labels)."""
    source_urls = [str(u) for u in (ev.source_urls or []) if u]
    primary_url = source_urls[0] if source_urls else None
    has_regulation = bool((ev.full_regulation_markdown or "").strip())
    _, _, missing_count, missing_labels = evaluate_event_completeness(
        summary=ev.summary,
        regulation_md=ev.full_regulation_markdown,
        tariffs=tariffs,
        is_online=bool(ev.is_online),
        city=ev.city,
        venue=ev.venue,
        themes=ev.themes,
        source_urls=source_urls,
        extra_warnings=ev.missing_data_warnings or (),
    )
    return CatalogEventItemOut(
        event_id=ev.id,
        canonical_title=ev.canonical_title,
        event_format=normalize_event_format(ev.event_format),
        city=ev.city,
        is_online=bool(ev.is_online),
        venue=ev.venue,
        start_date=ev.start_date,
        end_date=ev.end_date,
        summary=ev.summary,
        themes=list(ev.themes or []),
        tariffs=tariffs,
        website_url=primary_url,
        source_urls=source_urls,
        has_regulation=has_regulation,
        missing_fields_count=missing_count,
        missing_fields_labels=missing_labels,
        documents=documents,
        data_status=normalize_data_status(ev.data_status),
        missing_data_warnings=list(ev.missing_data_warnings or []),
    )


def _build_event_detail(
    ev: Event,
    tariffs: list[TariffOptionOut],
    documents: list[EventDocumentOut],
) -> EventDetailOut:
    """Собирает полную карточку EventDetailOut (включая Markdown-регламент и прикрепленные PDF)."""
    base = _build_catalog_event_item(ev, tariffs, documents)
    return EventDetailOut(
        **base.model_dump(),
        full_regulation_markdown=ev.full_regulation_markdown,
    )


async def list_catalog_events(
    db: AsyncSession,
    *,
    city: str | None = None,
    event_format: ManagerEventFormat | None = None,
    data_status: EventDataStatusLiteral | None = None,
    date_from: datetime.date | None = None,
    date_to: datetime.date | None = None,
) -> ManagerEventsCatalogOut:
    """
    Загружает из БД мероприятия, их тарифы и прикрепленные PDF-документы для вкладки «База мероприятий»
    с фильтрацией по статусу, городу, формату и диапазону дат.
    """
    events_out: list[CatalogEventItemOut] = []

    ev_stmt = select(Event)
    if data_status is not None:
        ev_stmt = ev_stmt.where(Event.data_status == data_status)
        if data_status == "ready":
            ev_stmt = ev_stmt.where(Event.is_active.is_(True))
    else:
        ev_stmt = ev_stmt.where(
            (Event.is_active.is_(True)) | (Event.data_status == "needs_enrichment"),
            Event.data_status != "archived",
        )

    if city is not None and city.strip():
        clean_city = city.strip()
        if clean_city.lower() in ("онлайн", "online"):
            ev_stmt = ev_stmt.where(Event.is_online.is_(True))
        else:
            norm_city = normalize_city(clean_city)
            target_city = norm_city if norm_city else clean_city
            ev_stmt = ev_stmt.where(Event.city.ilike(target_city))

    if event_format is not None:
        ev_stmt = ev_stmt.where(Event.event_format == event_format)

    if date_from is not None:
        ev_stmt = ev_stmt.where(Event.end_date >= date_from)

    if date_to is not None:
        ev_stmt = ev_stmt.where(Event.start_date <= date_to)

    ev_stmt = ev_stmt.order_by(Event.start_date.asc(), Event.id.asc())
    ev_res = await db.execute(ev_stmt)
    db_events = ev_res.scalars().all()

    tariffs_by_event: dict[int, list[TariffOptionOut]] = defaultdict(list)
    docs_by_event: dict[int, list[EventDocumentOut]] = defaultdict(list)
    if db_events:
        event_ids = [ev.id for ev in db_events]
        tar_stmt = (
            select(EventTariff)
            .where(EventTariff.event_id.in_(event_ids))
            .order_by(EventTariff.id.asc())
        )
        tar_res = await db.execute(tar_stmt)
        for t in tar_res.scalars().all():
            tariffs_by_event[t.event_id].append(build_tariff_option(t))

        doc_stmt = (
            select(EventDocument)
            .where(EventDocument.event_id.in_(event_ids))
            .order_by(EventDocument.created_at.desc(), EventDocument.id.desc())
        )
        doc_res = await db.execute(doc_stmt)
        for doc in doc_res.scalars().all():
            docs_by_event[doc.event_id].append(_to_event_document_out(doc))

    for ev in db_events:
        events_out.append(
            _build_catalog_event_item(
                ev,
                tariffs_by_event.get(ev.id, []),
                docs_by_event.get(ev.id, []),
            )
        )

    return ManagerEventsCatalogOut(
        total_count=len(events_out),
        events=events_out,
    )


async def _try_compute_event_embedding(
    title: str,
    summary: str,
    themes: Sequence[str],
) -> list[float] | None:
    """Вычисляет вектор summary_embedding с безопасной деградацией при отсутствии ключа или сбое шлюза."""
    emb_text = f"{title}. {summary}. Темы: {', '.join(themes)}".strip()
    try:
        return await get_embedding(emb_text)
    except (RuntimeError, APIError, httpx.HTTPError, TimeoutError, ValueError) as exc:
        logger.warning(
            "Не удалось вычислить summary_embedding для мероприятия %r: %s",
            title,
            exc,
        )
        return None


async def _safe_sync_event_chunks(
    db: AsyncSession,
    event: Event,
    regulation_md: str,
) -> None:
    """Синхронизирует чанки регламента, безопасно обрабатывая недоступность шлюза эмбеддингов."""
    try:
        await _sync_event_chunks(db, event, regulation_md)
    except (RuntimeError, APIError, httpx.HTTPError, TimeoutError, ValueError) as exc:
        logger.warning(
            "Не удалось синхронизировать чанки регламента для event_id=%s: %s",
            event.id,
            exc,
        )


async def _load_event_tariffs_and_docs(
    db: AsyncSession,
    event_id: int,
) -> tuple[list[EventTariff], list[EventDocument]]:
    """Загружает актуальные тарифы и прикрепленные PDF-документы одного мероприятия."""
    tar_res = await db.execute(
        select(EventTariff)
        .where(EventTariff.event_id == event_id)
        .order_by(EventTariff.id.asc())
    )
    doc_res = await db.execute(
        select(EventDocument)
        .where(EventDocument.event_id == event_id)
        .order_by(EventDocument.created_at.desc(), EventDocument.id.desc())
    )
    return list(tar_res.scalars().all()), list(doc_res.scalars().all())


async def get_event_detail(
    db: AsyncSession,
    event_id: int,
) -> EventDetailOut:
    """Возвращает полную карточку мероприятия (включая регламент, тарифы и PDF-документы)."""
    ev = await db.get(Event, event_id)
    if ev is None:
        raise WorkspaceNotFoundError(f"Мероприятие с ID={event_id} не найдено.")

    tariffs, docs = await _load_event_tariffs_and_docs(db, ev.id)
    return _build_event_detail(
        ev,
        [build_tariff_option(t) for t in tariffs],
        [_to_event_document_out(d) for d in docs],
    )


async def create_event_manual(
    db: AsyncSession,
    payload: EventCreateManualIn,
) -> EventDetailOut:
    """
    Создает карточку мероприятия вручную по полям: сохраняет Event и EventTariff,
    вычисляет summary_embedding, чанки регламента, data_status и missing_fields_count.
    """
    embedding_vec = await _try_compute_event_embedding(
        payload.canonical_title,
        payload.summary,
        payload.themes,
    )

    event = Event(
        canonical_title=payload.canonical_title,
        normalized_title=payload.canonical_title.strip().lower(),
        event_format=payload.event_format,
        city=payload.city,
        is_online=payload.is_online,
        venue=payload.venue,
        start_date=payload.start_date,
        end_date=payload.end_date,
        summary=payload.summary,
        full_regulation_markdown=payload.full_regulation_markdown,
        themes=list(payload.themes),
        source_urls=list(payload.source_urls),
        summary_embedding=embedding_vec,
        last_scraped_at=datetime.datetime.now(datetime.UTC),
    )
    db.add(event)
    await db.flush()

    tariff_rows: list[EventTariff] = []
    for t_in in payload.tariffs:
        t_row = EventTariff(
            event_id=event.id,
            tariff_name=t_in.tariff_name,
            participation_role=t_in.participation_role,
            base_price=t_in.price,
            is_vat_included=t_in.is_vat_included,
            included_benefits=t_in.included_benefits,
        )
        db.add(t_row)
        tariff_rows.append(t_row)
    await db.flush()

    data_status, warnings, _, _ = evaluate_event_completeness(
        summary=event.summary,
        regulation_md=event.full_regulation_markdown,
        tariffs=tariff_rows,
        is_online=bool(event.is_online),
        city=event.city,
        venue=event.venue,
        themes=event.themes,
        source_urls=event.source_urls,
    )
    event.data_status = data_status
    event.missing_data_warnings = warnings
    event.is_active = data_status == "ready"

    await _safe_sync_event_chunks(db, event, event.full_regulation_markdown or "")
    await db.flush()

    detail_out = _build_event_detail(
        event,
        [build_tariff_option(t) for t in tariff_rows],
        [],
    )
    await db.commit()
    return detail_out


async def _sync_manual_event_tariffs(
    db: AsyncSession,
    event_id: int,
    incoming_tariffs: list[EventTariffWriteIn],
) -> list[EventTariff]:
    """Синхронизирует список тарифов события при ручном редактировании (update / insert / delete)."""
    existing_res = await db.execute(
        select(EventTariff)
        .where(EventTariff.event_id == event_id)
        .order_by(EventTariff.id.asc())
    )
    existing_tariffs = list(existing_res.scalars().all())
    existing_by_id = {t.id: t for t in existing_tariffs}

    seen_ids: set[int] = set()
    for t_in in incoming_tariffs:
        if t_in.tariff_id is not None:
            if t_in.tariff_id in seen_ids:
                raise WorkspaceValidationError(
                    f"Дублирование tariff_id={t_in.tariff_id} в списке тарифов не допускается."
                )
            if t_in.tariff_id not in existing_by_id:
                raise WorkspaceValidationError(
                    f"Тариф ID={t_in.tariff_id} не принадлежит мероприятию ID={event_id}."
                )
            seen_ids.add(t_in.tariff_id)

    for t_in in incoming_tariffs:
        if t_in.tariff_id is not None:
            row = existing_by_id[t_in.tariff_id]
            row.tariff_name = t_in.tariff_name
            row.participation_role = t_in.participation_role
            row.base_price = t_in.price
            row.is_vat_included = t_in.is_vat_included
            row.included_benefits = t_in.included_benefits
        else:
            db.add(
                EventTariff(
                    event_id=event_id,
                    tariff_name=t_in.tariff_name,
                    participation_role=t_in.participation_role,
                    base_price=t_in.price,
                    is_vat_included=t_in.is_vat_included,
                    included_benefits=t_in.included_benefits,
                )
            )

    for existing_id, row in existing_by_id.items():
        if existing_id not in seen_ids:
            await db.delete(row)

    await db.flush()
    refreshed_res = await db.execute(
        select(EventTariff)
        .where(EventTariff.event_id == event_id)
        .order_by(EventTariff.id.asc())
    )
    return list(refreshed_res.scalars().all())


async def update_event_manual(
    db: AsyncSession,
    event_id: int,
    payload: EventUpdateIn,
) -> EventDetailOut:
    """
    Попольное редактирование карточки мероприятия и синхронизация тарифов:
    пересчитывает summary_embedding (при изменении title/summary/themes), чанки регламента
    (при изменении full_regulation_markdown), data_status/missing_fields_count и сбрасывает llm_cache.
    """
    event = await db.get(Event, event_id)
    if event is None:
        raise WorkspaceNotFoundError(f"Мероприятие с ID={event_id} не найдено.")

    fields_set = payload.model_fields_set

    new_start_date = (
        payload.start_date
        if ("start_date" in fields_set and payload.start_date is not None)
        else event.start_date
    )
    new_end_date = (
        payload.end_date
        if ("end_date" in fields_set and payload.end_date is not None)
        else event.end_date
    )
    if new_end_date < new_start_date:
        raise WorkspaceValidationError("Дата окончания не может быть раньше даты начала.")

    new_city = payload.city if "city" in fields_set else event.city
    new_is_online = (
        payload.is_online
        if ("is_online" in fields_set and payload.is_online is not None)
        else bool(event.is_online)
    )
    if not new_city and not new_is_online:
        raise WorkspaceValidationError("Укажите город или выберите онлайн-формат.")

    embedding_needs_update = False
    regulation_changed = False
    tariffs_changed = False

    if "canonical_title" in fields_set and payload.canonical_title is not None:
        if payload.canonical_title != event.canonical_title:
            embedding_needs_update = True
        event.canonical_title = payload.canonical_title
        event.normalized_title = payload.canonical_title.strip().lower()
    if "event_format" in fields_set and payload.event_format is not None:
        event.event_format = payload.event_format
    if "city" in fields_set:
        event.city = new_city
    if "is_online" in fields_set and payload.is_online is not None:
        event.is_online = new_is_online
    if "venue" in fields_set:
        event.venue = payload.venue
    if "start_date" in fields_set and payload.start_date is not None:
        event.start_date = new_start_date
    if "end_date" in fields_set and payload.end_date is not None:
        event.end_date = new_end_date
    if "summary" in fields_set and payload.summary is not None:
        if payload.summary != event.summary:
            embedding_needs_update = True
        event.summary = payload.summary
    if "themes" in fields_set and payload.themes is not None:
        if list(payload.themes) != list(event.themes or []):
            embedding_needs_update = True
        event.themes = list(payload.themes)
    if "source_urls" in fields_set and payload.source_urls is not None:
        event.source_urls = list(payload.source_urls)
    if "full_regulation_markdown" in fields_set:
        if payload.full_regulation_markdown != event.full_regulation_markdown:
            regulation_changed = True
        event.full_regulation_markdown = payload.full_regulation_markdown

    if "tariffs" in fields_set and payload.tariffs is not None:
        current_tariffs = await _sync_manual_event_tariffs(db, event.id, payload.tariffs)
        tariffs_changed = True
        _, current_docs = await _load_event_tariffs_and_docs(db, event.id)
    else:
        current_tariffs, current_docs = await _load_event_tariffs_and_docs(db, event.id)

    prior_warnings = list(event.missing_data_warnings or [])
    if tariffs_changed:
        prior_warnings = [w for w in prior_warnings if w not in _MANUAL_TARIFF_CLEARED_WARNINGS]

    computed_status, computed_warnings, _, _ = evaluate_event_completeness(
        summary=event.summary,
        regulation_md=event.full_regulation_markdown,
        tariffs=current_tariffs,
        is_online=bool(event.is_online),
        city=event.city,
        venue=event.venue,
        themes=event.themes,
        source_urls=event.source_urls,
        extra_warnings=prior_warnings,
    )
    event.missing_data_warnings = computed_warnings
    if event.data_status != "archived":
        event.data_status = computed_status
        event.is_active = computed_status == "ready"

    if embedding_needs_update:
        new_vec = await _try_compute_event_embedding(
            event.canonical_title,
            event.summary,
            event.themes or [],
        )
        if new_vec is not None:
            event.summary_embedding = new_vec

    if regulation_changed:
        await _safe_sync_event_chunks(db, event, event.full_regulation_markdown or "")

    await invalidate_rag_cache(db, event.id)
    await db.flush()

    detail_out = _build_event_detail(
        event,
        [build_tariff_option(t) for t in current_tariffs],
        [_to_event_document_out(d) for d in current_docs],
    )
    await db.commit()
    return detail_out


@dataclass
class _ResolvedBucket:
    message_id: int
    event_id: int | None
    event_title: str | None
    question_text: str
    question_created_at: str | None
    replies: list[SelectionResolvedReplyOut]


def _find_legacy_target_client_message(
    turns_for_event: list[tuple[ChatMessage, Event | None]],
    replied_client_ids: set[int],
) -> tuple[ChatMessage, Event | None] | None:
    """Резервный поиск вопроса клиента для старых ответов менеджера с reply_to_message_id=None."""
    for c_msg, c_ev in reversed(turns_for_event):
        if c_msg.id not in replied_client_ids:
            return c_msg, c_ev
    return turns_for_event[-1] if turns_for_event else None


async def get_selection_activity_summary(
    db: AsyncSession,
    selection_id: int,
    manager_id: int,
) -> SelectionActivityOut:
    """
    Возвращает реакции клиента по элементам подборки, открытые вопросы (needs_manager_attention=True)
    и историю решенных вопросов с ответами куратора.
    """
    await _get_owned_selection(db, selection_id, manager_id)

    items_stmt = (
        select(SelectionItem, Event)
        .join(Event, SelectionItem.event_id == Event.id)
        .where(SelectionItem.selection_id == selection_id)
    )
    items_res = await db.execute(items_stmt)
    reaction_items: list[SelectionItemReactionActivity] = []
    for item, event in items_res.all():
        if item.client_reaction and item.client_reaction != "pending":
            reaction_items.append(
                SelectionItemReactionActivity(
                    item_id=item.id,
                    event_id=event.id,
                    event_title=event.canonical_title,
                    reaction=item.client_reaction,
                    comment=item.client_comment,
                )
            )

    pending_stmt = (
        select(ChatMessage, Event)
        .outerjoin(Event, ChatMessage.event_id == Event.id)
        .where(
            ChatMessage.selection_id == selection_id,
            ChatMessage.sender_role == "client",
            ChatMessage.needs_manager_attention.is_(True),
        )
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    )
    pending_res = await db.execute(pending_stmt)
    question_items: list[SelectionQuestionActivity] = [
        SelectionQuestionActivity(
            message_id=msg.id,
            event_id=msg.event_id,
            event_title=event.canonical_title if event else None,
            question_text=msg.message_text,
            created_at=_format_iso_ts(msg.created_at),
        )
        for msg, event in pending_res.all()
    ]

    history_stmt = (
        select(ChatMessage, Event)
        .outerjoin(Event, ChatMessage.event_id == Event.id)
        .where(
            ChatMessage.selection_id == selection_id,
            ChatMessage.sender_role.in_(("client", "manager")),
        )
        .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
    )
    history_res = await db.execute(history_stmt)

    client_msgs_by_id: dict[int, tuple[ChatMessage, Event | None]] = {}
    turns_by_event: dict[int | None, list[tuple[ChatMessage, Event | None]]] = defaultdict(list)
    replied_client_ids: set[int] = set()
    resolved_buckets: dict[int, _ResolvedBucket] = {}

    for msg, ev in history_res.all():
        if msg.sender_role == "client":
            client_msgs_by_id[msg.id] = (msg, ev)
            turns_by_event[msg.event_id].append((msg, ev))
        elif msg.sender_role == "manager":
            target_pair: tuple[ChatMessage, Event | None] | None = None
            if msg.reply_to_message_id is not None:
                target_pair = client_msgs_by_id.get(msg.reply_to_message_id)
            else:
                target_pair = _find_legacy_target_client_message(
                    turns_by_event.get(msg.event_id, []), replied_client_ids
                )

            reply_entry = SelectionResolvedReplyOut(
                reply_message_id=msg.id,
                reply_text=msg.message_text,
                created_at=_format_iso_ts(msg.created_at),
            )

            if target_pair is not None:
                q_msg, q_ev = target_pair
                replied_client_ids.add(q_msg.id)
                bucket_key = q_msg.id
                if bucket_key not in resolved_buckets:
                    resolved_buckets[bucket_key] = _ResolvedBucket(
                        message_id=q_msg.id,
                        event_id=q_msg.event_id,
                        event_title=q_ev.canonical_title if q_ev else None,
                        question_text=q_msg.message_text,
                        question_created_at=_format_iso_ts(q_msg.created_at),
                        replies=[],
                    )
            else:
                bucket_key = -msg.id
                resolved_buckets[bucket_key] = _ResolvedBucket(
                    message_id=msg.id,
                    event_id=msg.event_id,
                    event_title=ev.canonical_title if ev else None,
                    question_text="Прямой комментарий куратора",
                    question_created_at=None,
                    replies=[],
                )

            resolved_buckets[bucket_key].replies.append(reply_entry)

    resolved_items: list[SelectionResolvedQuestionActivity] = []
    for bucket in resolved_buckets.values():
        last_reply = bucket.replies[-1]
        resolved_items.append(
            SelectionResolvedQuestionActivity(
                message_id=bucket.message_id,
                event_id=bucket.event_id,
                event_title=bucket.event_title,
                question_text=bucket.question_text,
                question_created_at=bucket.question_created_at,
                replies=bucket.replies,
                latest_reply_text=last_reply.reply_text,
                replied_at=last_reply.created_at,
            )
        )

    resolved_items.sort(
        key=lambda item: (item.replied_at or "", item.replies[-1].reply_message_id),
        reverse=True,
    )

    return SelectionActivityOut(
        selection_id=selection_id,
        reactions=reaction_items,
        pending_questions=question_items,
        resolved_questions=resolved_items,
    )


async def reply_to_client_question_workspace(
    db: AsyncSession,
    selection_id: int,
    manager_id: int,
    payload: ManagerReplyIn,
) -> ManagerReplyOut:
    """Сбрасывает needs_manager_attention у исходного вопроса и публикует ответ менеджера в чат."""
    await _get_owned_selection(db, selection_id, manager_id)

    target_msg = await db.get(ChatMessage, payload.message_id)
    if target_msg is None or target_msg.selection_id != selection_id:
        raise WorkspaceNotFoundError(
            f"Сообщение #{payload.message_id} не найдено в указанной подборке."
        )

    if target_msg.sender_role != "client":
        raise WorkspaceValidationError(
            "Ответить можно только на вопрос клиента (sender_role='client')."
        )

    target_msg.needs_manager_attention = False

    reply_msg = ChatMessage(
        selection_id=selection_id,
        event_id=target_msg.event_id,
        reply_to_message_id=target_msg.id,
        sender_role="manager",
        message_text=payload.reply_text.strip(),
        needs_manager_attention=False,
    )
    db.add(reply_msg)
    await db.commit()
    await db.refresh(reply_msg)

    return ManagerReplyOut(
        message_id=target_msg.id,
        reply_message_id=reply_msg.id,
        success=True,
        message="Ответ менеджера успешно отправлен в витрину клиента.",
    )
