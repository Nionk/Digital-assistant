"""
Adversarial & Edge-Case Suite для v2-рефакторинга ГК «СКАРТ» (Этап 5).
Покрывает все 16 обязательных кейсов-ловушек полностью автономно (без PostgreSQL и сети):
  1-6.  Matcher / Цены / Приоритет платных над 0 ₽ / Персистентность альтернатив
  7-8.  Профайлер / Кросс-проверка разрядности бюджета / Маппинг «Посетитель» -> delegate
  9-13. PDF-хранилище / Явная привязка event_id / SHA-256 идемпотентность / JWT + IDOR + path traversal / TTL 90d / PyMuPDF find_tables()
  14-15. Попольный CRUD (POST /events/manual, PATCH /events/{id}), полнота, НДС и инвалидация RAG-кэша
  16.   Реестр 5 источников парсера и доменный pre-filter строительство/архитектура vs интерьер/мебель/медицина
"""

import asyncio
import datetime
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pymupdf as fitz
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

# Добавляем директорию backend в sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import app.api.manager as manager_module
from app.core import security as security_module
from app.core.database import get_async_session
from app.core.security import create_access_token, get_current_manager
from app.main import app
from app.models.models import (
    Client,
    Event,
    EventDocument,
    EventTariff,
    Selection,
    SelectionItem,
    User,
)
from app.schemas.event_ingestion import EventIngestionSchema, TariffExtracted
from app.schemas.manager import ClientQueryExtracted, MatchRequestIn, TariffOptionOut
from app.services import manager_workspace as workspace_module
from app.services import matcher as matcher_pkg
from app.services import pdf_storage as pdf_storage_module
from app.services import profiler as profiler_pkg
from app.services import scraper as scraper_pkg
from app.services.matcher import (
    ScoredEventCandidate,
    build_bundles,
    get_scored_candidates,
    run_client_matching_pipeline,
)
from app.services.matcher.candidates import _build_sql_filter_conditions
from app.services.pdf_storage import (
    cleanup_expired_event_pdfs,
    resolve_document_disk_path,
    save_event_pdf_document,
)
from app.services.profiler import extract_client_profile, extract_profile_heuristic
from app.services.scraper import (
    CUSTOMER_SOURCES_REGISTRY,
    extract_discovery_candidates,
    extract_relevant_pdf_text_sync,
)
from app.services.scraper.ingestion import evaluate_event_completeness
from app.services.scraper.sources import _is_obvious_b2c


def _long_summary(prefix: str = "Ключевой B2B-форум для застройщиков и архитекторов.") -> str:
    return (
        f"{prefix} В деловой программе — комплексное развитие территорий (КРТ), цифровое "
        "BIM-проектирование жилых комплексов, стандарты градостроительства, экономика "
        "девелоперских проектов, инженерная инфраструктура и переговоры с руководителями "
        "крупнейших проектных бюро и строительных холдингов России."
    )


def _long_regulation(title: str = "Форум Строителей 2026") -> str:
    return (
        f"## Программа {title}\n"
        "Пленарная сессия по КРТ, градостроительной политике и цифровизации стройки. "
        "Круглые столы по BIM/ТИМ, инженерным сетям, фасадным системам и девелопменту. "
        "## Условия участия и аккредитации\n"
        "Регистрация участников открыта на официальном сайте организатора. Бесплатная замена "
        "участника допускается не позднее чем за 3 рабочих дня до начала мероприятия. "
        "Оплата по безналичному расчёту с предоставлением закрывающих документов и УПД. "
        "Возврат 100% оплаты возможен при письменной отмене не позднее чем за 14 календарных дней. "
        "## Требования к спикерам\n"
        "Тезисы доклада и презентация в формате 16:9 направляются в программный комитет за 10 дней."
    )


def _make_event(
    event_id: int,
    title: str,
    *,
    start_date: datetime.date,
    end_date: datetime.date | None = None,
    city: str = "Москва",
    is_online: bool = False,
    data_status: str = "ready",
    is_active: bool = True,
) -> Event:
    return Event(
        id=event_id,
        canonical_title=title,
        normalized_title=title.lower(),
        event_format="forum",
        city=city,
        is_online=is_online,
        venue="ЦВК Экспоцентр",
        start_date=start_date,
        end_date=end_date or start_date,
        summary=_long_summary(title),
        full_regulation_markdown=_long_regulation(title),
        themes=["строительство", "девелопмент", "архитектура"],
        source_urls=[f"https://events.example.ru/event-{event_id}"],
        data_status=data_status,
        is_active=is_active,
        missing_data_warnings=[],
    )


def _make_tariff_opt(
    tariff_id: int,
    name: str,
    role: str,
    price: float | None,
) -> TariffOptionOut:
    return TariffOptionOut(
        tariff_id=tariff_id,
        tariff_name=name,
        participation_role=role,  # type: ignore[arg-type]
        price=price,
        is_vat_included=True,
        included_benefits=f"Опции тарифа {name}",
    )


def _make_candidate(
    event_id: int,
    title: str,
    start_date: datetime.date,
    tariffs: list[TariffOptionOut],
    *,
    rrf_score: float = 0.030,
) -> ScoredEventCandidate:
    ev = _make_event(event_id, title, start_date=start_date)
    priced = [t for t in tariffs if t.price is not None]
    return ScoredEventCandidate(
        event=ev,
        rrf_score=rrf_score,
        all_tariffs=tariffs,
        priced_tariffs=priced,
    )


class _InMemoryV2Store:
    """Легковесное in-memory хранилище ORM-сущностей для автономного тестирования без PostgreSQL."""

    def __init__(self) -> None:
        self.users: dict[int, User] = {}
        self.clients: dict[int, Client] = {}
        self.events: dict[int, Event] = {}
        self.tariffs: dict[int, EventTariff] = {}
        self.documents: dict[int, EventDocument] = {}
        self.selections: dict[int, Selection] = {}
        self.selection_items: dict[int, SelectionItem] = {}
        self._seq: dict[str, int] = {
            "user": 1,
            "client": 1,
            "event": 1,
            "tariff": 1,
            "document": 1,
            "selection": 1,
            "selection_item": 1,
        }

    def _next_id(self, bucket: str, existing: dict[int, object]) -> int:
        val = max(self._seq[bucket], (max(existing) + 1) if existing else 1)
        self._seq[bucket] = val + 1
        return val

    def put(self, obj: object) -> None:
        now = datetime.datetime.now(datetime.UTC)
        if isinstance(obj, User):
            if obj.id is None:
                obj.id = self._next_id("user", self.users)
            self.users[obj.id] = obj
        elif isinstance(obj, Client):
            if obj.id is None:
                obj.id = self._next_id("client", self.clients)
            self.clients[obj.id] = obj
        elif isinstance(obj, Event):
            if obj.id is None:
                obj.id = self._next_id("event", self.events)
            self.events[obj.id] = obj
        elif isinstance(obj, EventTariff):
            if obj.id is None:
                obj.id = self._next_id("tariff", self.tariffs)
            self.tariffs[obj.id] = obj
        elif isinstance(obj, EventDocument):
            if obj.id is None:
                obj.id = self._next_id("document", self.documents)
            if obj.created_at is None:
                obj.created_at = now
            self.documents[obj.id] = obj
        elif isinstance(obj, Selection):
            if obj.id is None:
                obj.id = self._next_id("selection", self.selections)
            if obj.magic_token is None:
                obj.magic_token = uuid4()
            if obj.created_at is None:
                obj.created_at = now
            self.selections[obj.id] = obj
        elif isinstance(obj, SelectionItem):
            if obj.id is None:
                obj.id = self._next_id("selection_item", self.selection_items)
            self.selection_items[obj.id] = obj


class _FakeV2AsyncSession:
    """Имитация SQLAlchemy AsyncSession для offline-тестов API, matcher, pdf_storage и CRUD."""

    def __init__(self, store: _InMemoryV2Store) -> None:
        self.store = store
        self.new: set[object] = set()
        self.commits: int = 0

    def add(self, obj: object) -> None:
        self.new.add(obj)
        self.store.put(obj)

    async def delete(self, obj: object) -> None:
        if isinstance(obj, EventTariff) and obj.id is not None:
            self.store.tariffs.pop(obj.id, None)
        elif isinstance(obj, EventDocument) and obj.id is not None:
            self.store.documents.pop(obj.id, None)
        elif isinstance(obj, Selection) and obj.id is not None:
            self.store.selections.pop(obj.id, None)
        elif isinstance(obj, SelectionItem) and obj.id is not None:
            self.store.selection_items.pop(obj.id, None)

    async def flush(self) -> None:
        for obj in list(self.new):
            self.store.put(obj)

    async def commit(self) -> None:
        await self.flush()
        self.new.clear()
        self.commits += 1

    async def rollback(self) -> None:
        self.new.clear()

    async def refresh(self, obj: object) -> None:
        self.store.put(obj)

    async def get(self, model: type[object], pk: int) -> object | None:
        if model is User:
            return self.store.users.get(pk)
        if model is Client:
            return self.store.clients.get(pk)
        if model is Event:
            return self.store.events.get(pk)
        if model is EventTariff:
            return self.store.tariffs.get(pk)
        if model is EventDocument:
            return self.store.documents.get(pk)
        if model is Selection:
            return self.store.selections.get(pk)
        return None

    async def scalar(self, stmt) -> object:
        sql = " ".join(str(stmt).split())
        try:
            params = stmt.compile().params
        except (SQLAlchemyError, AttributeError, TypeError):
            params = {}
        if "count(event_tariffs.id)" in sql.lower():
            ev_id = next((v for v in params.values() if isinstance(v, int)), None)
            if ev_id is not None:
                return sum(1 for t in self.store.tariffs.values() if t.event_id == ev_id)
            return len(self.store.tariffs)
        return 0

    async def execute(self, stmt) -> MagicMock:
        sql = " ".join(str(stmt).split())
        res = MagicMock()
        try:
            params = stmt.compile().params
        except (SQLAlchemyError, AttributeError, TypeError):
            params = {}

        # DELETE statements
        if sql.startswith("DELETE FROM selections"):
            cid = params.get("client_id_1")
            st = params.get("status_1")
            to_del = [
                sid
                for sid, s in self.store.selections.items()
                if (cid is None or s.client_id == cid) and (st is None or s.status == st)
            ]
            for sid in to_del:
                self.store.selections.pop(sid, None)
                for iid in [k for k, it in self.store.selection_items.items() if it.selection_id == sid]:
                    self.store.selection_items.pop(iid, None)
            return res

        if sql.startswith("DELETE FROM selection_items"):
            sid = next((v for v in params.values() if isinstance(v, int)), None)
            for iid in [
                k
                for k, it in self.store.selection_items.items()
                if sid is None or it.selection_id == sid
            ]:
                self.store.selection_items.pop(iid, None)
            return res

        if sql.startswith("DELETE FROM "):
            return res

        # SELECT users (для реальной JWT-проверки get_current_manager)
        if "FROM users" in sql:
            rows = list(self.store.users.values())
            uid = params.get("id_1")
            if isinstance(uid, int):
                rows = [u for u in rows if u.id == uid]
            res.scalar_one_or_none.return_value = rows[0] if rows else None
            res.scalars.return_value.all.return_value = rows
            return res

        # SELECT clients
        if "FROM clients" in sql:
            rows = list(self.store.clients.values())
            cid = params.get("id_1")
            if isinstance(cid, int):
                rows = [c for c in rows if c.id == cid]
            res.scalar_one_or_none.return_value = rows[0] if rows else None
            res.scalars.return_value.all.return_value = rows
            return res

        # SELECT selections
        if "FROM selections" in sql:
            rows = list(self.store.selections.values())
            sid = params.get("id_1")
            if isinstance(sid, int):
                rows = [s for s in rows if s.id == sid]
            cid = params.get("client_id_1")
            if isinstance(cid, int):
                rows = [s for s in rows if s.client_id == cid]
            if "EXISTS (SELECT 1 FROM selection_items" in sql:
                rows = [
                    s
                    for s in rows
                    if any(it.selection_id == s.id for it in self.store.selection_items.values())
                ]
            rows.sort(key=lambda s: (s.created_at or datetime.datetime.min.replace(tzinfo=datetime.UTC), s.id or 0), reverse=True)
            res.scalar_one_or_none.return_value = rows[0] if rows else None
            res.scalars.return_value.all.return_value = rows
            return res

        # SELECT selection_items
        if "FROM selection_items" in sql:
            rows = list(self.store.selection_items.values())
            sid = next((v for v in params.values() if isinstance(v, int)), None)
            if sid is not None:
                rows = [it for it in rows if it.selection_id == sid]
            rows.sort(key=lambda it: (it.bundle_group, it.id or 0))
            res.scalars.return_value.all.return_value = rows
            return res

        # SELECT event_documents (включая JOIN events для cleanup_expired_event_pdfs)
        if "FROM event_documents" in sql:
            rows = list(self.store.documents.values())
            if "JOIN events" in sql:
                cutoff = next((v for v in params.values() if isinstance(v, datetime.date)), None)
                filtered: list[EventDocument] = []
                for doc in rows:
                    ev = self.store.events.get(doc.event_id)
                    if ev is None:
                        continue
                    if "storage_path IS NOT NULL" in sql and doc.storage_path is None:
                        continue
                    if "file_deleted_at IS NULL" in sql and doc.file_deleted_at is not None:
                        continue
                    if cutoff is not None and not (ev.end_date < cutoff):
                        continue
                    filtered.append(doc)
                rows = filtered
            else:
                ev_id = params.get("event_id_1")
                if isinstance(ev_id, int):
                    rows = [d for d in rows if d.event_id == ev_id]
                sha = params.get("sha256_1")
                if isinstance(sha, str):
                    rows = [d for d in rows if d.sha256 == sha]
                if "storage_path IS NOT NULL" in sql:
                    rows = [d for d in rows if d.storage_path is not None]
                if "file_deleted_at IS NULL" in sql:
                    rows = [d for d in rows if d.file_deleted_at is None]
                rows.sort(key=lambda d: d.id or 0, reverse=True)

            if sql.startswith("SELECT event_documents.id FROM event_documents"):
                ids = [d.id for d in rows if d.id is not None]
                res.scalars.return_value.all.return_value = ids
                res.scalar_one_or_none.return_value = ids[0] if ids else None
            else:
                res.scalars.return_value.all.return_value = rows
                res.scalar_one_or_none.return_value = rows[0] if rows else None
            return res

        # SELECT event_tariffs
        if "FROM event_tariffs" in sql:
            rows = list(self.store.tariffs.values())
            ev_id_single = params.get("event_id_1")
            if isinstance(ev_id_single, int):
                rows = [t for t in rows if t.event_id == ev_id_single]
            elif "event_tariffs.event_id IN" in sql:
                id_set: set[int] = set()
                for val in params.values():
                    if isinstance(val, (list, tuple, set)):
                        id_set.update(int(x) for x in val)
                    elif isinstance(val, int):
                        id_set.add(val)
                rows = [t for t in rows if t.event_id in id_set]
            elif "event_tariffs.id IN" in sql:
                id_set = set()
                for val in params.values():
                    if isinstance(val, (list, tuple, set)):
                        id_set.update(int(x) for x in val)
                    elif isinstance(val, int):
                        id_set.add(val)
                rows = [t for t in rows if t.id in id_set]
            rows.sort(key=lambda t: t.id or 0)
            res.scalars.return_value.all.return_value = rows
            res.scalar_one_or_none.return_value = rows[0] if rows else None
            return res

        # SELECT events
        if "FROM events" in sql:
            rows = list(self.store.events.values())
            if "events.id IN" in sql:
                id_set = set()
                for val in params.values():
                    if isinstance(val, (list, tuple, set)):
                        id_set.update(int(x) for x in val)
                    elif isinstance(val, int):
                        id_set.add(val)
                rows = [e for e in rows if e.id in id_set]
            elif "events.id =" in sql:
                ev_id = params.get("id_1")
                if isinstance(ev_id, int):
                    rows = [e for e in rows if e.id == ev_id]
            res.scalars.return_value.all.return_value = rows
            res.scalar_one_or_none.return_value = rows[0] if rows else None
            return res

        res.scalars.return_value.all.return_value = []
        res.scalar_one_or_none.return_value = None
        return res


class TestV2MatcherPricingAndPersistence(unittest.IsolatedAsyncioTestCase):
    """Кейсы 1-6: запрет «По запросу», приоритет платных (> 0 ₽) над бесплатными (0 ₽), персистентность альтернатив."""

    async def test_01_on_request_only_event_never_matched_and_needs_enrichment(self) -> None:
        on_req_event = _make_event(101, "Форум По Запросу 2026", start_date=datetime.date(2026, 12, 5))
        on_req_tariff = EventTariff(
            id=1001,
            event_id=101,
            tariff_name="Партнёр",
            participation_role="sponsor",
            base_price=None,
            is_vat_included=True,
        )

        # 1. Детерминированный gate полноты помечает событие без цены как needs_enrichment
        status, warnings, missing_count, missing_labels = evaluate_event_completeness(
            summary=on_req_event.summary,
            regulation_md=on_req_event.full_regulation_markdown,
            tariffs=[on_req_tariff],
            is_online=False,
            city=on_req_event.city,
            venue=on_req_event.venue,
            themes=on_req_event.themes,
            source_urls=on_req_event.source_urls,
        )
        self.assertEqual(status, "needs_enrichment")
        self.assertIn("no_priced_tariffs", warnings)
        self.assertGreaterEqual(missing_count, 1)
        self.assertIn("Нет тарифов с известной стоимостью", missing_labels)

        # 2. SQL-фильтры матчера строго требуют data_status='ready' и base_price IS NOT NULL
        profile = ClientQueryExtracted(
            cities=["Москва"],
            total_budget_max=300000.0,
            target_events_count=2,
            required_roles=["delegate"],
            themes_keywords=["строительство"],
            semantic_search_query="строительный форум",
        )
        sql_clauses = " AND ".join(
            str(cond) for cond in _build_sql_filter_conditions(profile, datetime.date(2026, 11, 1))
        )
        self.assertIn("events.data_status =", sql_clauses)
        self.assertIn("event_tariffs.base_price IS NOT NULL", sql_clauses)

        # 3. get_scored_candidates отбрасывает событие без тарифов с известной ценой
        priced_event = _make_event(102, "Форум С Ценой 2026", start_date=datetime.date(2026, 12, 10))
        priced_tariff = EventTariff(
            id=1002,
            event_id=102,
            tariff_name="Посетитель",
            participation_role="delegate",
            base_price=50000.0,
            is_vat_included=True,
        )
        store = _InMemoryV2Store()
        store.put(on_req_event)
        store.put(on_req_tariff)
        store.put(priced_event)
        store.put(priced_tariff)
        session = _FakeV2AsyncSession(store)

        with (
            patch.object(matcher_pkg, "get_embedding", new=AsyncMock(return_value=[0.1] * 1024)),
            patch.object(
                matcher_pkg,
                "fetch_hybrid_rrf_candidates",
                new=AsyncMock(return_value=[(on_req_event, 0.040), (priced_event, 0.030)]),
            ),
        ):
            scored = await get_scored_candidates(session, profile, datetime.date(2026, 11, 1))  # type: ignore[arg-type]

        self.assertEqual([c.event.id for c in scored], [102])

        # 4. Даже при прямой передаче в build_bundles событие только с base_price=None исключается
        on_req_cand = _make_candidate(
            101,
            "Форум По Запросу 2026",
            datetime.date(2026, 12, 5),
            [_make_tariff_opt(1001, "По запросу", "delegate", None)],
            rrf_score=0.050,
        )
        priced_cand = _make_candidate(
            102,
            "Форум С Ценой 2026",
            datetime.date(2026, 12, 10),
            [_make_tariff_opt(1002, "Посетитель", "delegate", 50000.0)],
            rrf_score=0.025,
        )
        primary, alternatives = build_bundles([on_req_cand, priced_cand], profile)
        self.assertIsNotNone(primary)
        assert primary is not None
        self.assertEqual([c.event.id for c in primary.candidates], [102])
        self.assertNotIn(101, [c.event.id for c, _ in alternatives])

    def test_02_publish_selection_rejects_on_request_tariff_with_http_400(self) -> None:
        store = _InMemoryV2Store()
        mgr = User(id=1, email="mgr@skart.ru", password_hash="x", full_name="Менеджер")
        client = Client(id=10, manager_id=1, company_name="ООО СтройГрупп", raw_manager_notes="Тест")
        ev = _make_event(201, "Форум КРТ 2026", start_date=datetime.date(2026, 12, 10))
        t_on_req = EventTariff(
            id=2001,
            event_id=201,
            tariff_name="Экспонент (по запросу)",
            participation_role="sponsor",
            base_price=None,
            is_vat_included=True,
        )
        t_priced = EventTariff(
            id=2002,
            event_id=201,
            tariff_name="Посетитель",
            participation_role="delegate",
            base_price=65000.0,
            is_vat_included=True,
        )
        sel = Selection(id=301, client_id=10, status="draft", total_budget_limit=200000.0)
        for obj in (mgr, client, ev, t_on_req, t_priced, sel):
            store.put(obj)

        async def _override_session():
            yield _FakeV2AsyncSession(store)

        app.dependency_overrides[get_current_manager] = lambda: mgr
        app.dependency_overrides[get_async_session] = _override_session
        try:
            http_client = TestClient(app)
            res_400 = http_client.put(
                "/api/manager/selections/301/publish",
                json={
                    "final_pitch_text": "КП для клиента",
                    "final_items": [{"event_id": 201, "tariff_id": 2001, "ai_rationale": "Стенд"}],
                },
            )
            self.assertEqual(res_400.status_code, 400, res_400.text)
            self.assertIn("По запросу", res_400.json()["detail"])
            self.assertEqual(store.selections[301].status, "draft")

            # Позитивный контроль: с известной ценой публикация проходит успешно
            res_200 = http_client.put(
                "/api/manager/selections/301/publish",
                json={
                    "final_pitch_text": "КП для клиента",
                    "final_items": [{"event_id": 201, "tariff_id": 2002, "ai_rationale": "Посетитель"}],
                },
            )
            self.assertEqual(res_200.status_code, 200, res_200.text)
            self.assertEqual(res_200.json()["status"], "published")
            self.assertEqual(res_200.json()["total_package_price"], 65000.0)
        finally:
            app.dependency_overrides.clear()

    def test_03_paid_priority_fills_primary_with_3_paid_and_moves_free_to_alternatives(self) -> None:
        profile = ClientQueryExtracted(
            total_budget_max=300000.0,
            target_events_count=3,
            required_roles=["delegate"],
            min_speaker_events=0,
            themes_keywords=["строительство"],
            semantic_search_query="форумы по строительству",
        )
        # Adversarial: бесплатные события имеют БОЛЕЕ высокий rrf_score, но платные обязаны выиграть primary_bundle
        candidates = [
            _make_candidate(
                1, "Бесплатная Выставка 1", datetime.date(2026, 12, 1),
                [_make_tariff_opt(11, "Бесплатный билет", "delegate", 0.0)], rrf_score=0.045,
            ),
            _make_candidate(
                2, "Бесплатная Выставка 2", datetime.date(2026, 12, 4),
                [_make_tariff_opt(12, "Вход свободный", "delegate", 0.0)], rrf_score=0.044,
            ),
            _make_candidate(
                3, "Платный Форум 1", datetime.date(2026, 12, 7),
                [_make_tariff_opt(13, "Посетитель", "delegate", 60000.0)], rrf_score=0.032,
            ),
            _make_candidate(
                4, "Платный Форум 2", datetime.date(2026, 12, 10),
                [_make_tariff_opt(14, "Посетитель", "delegate", 70000.0)], rrf_score=0.031,
            ),
            _make_candidate(
                5, "Платный Форум 3", datetime.date(2026, 12, 14),
                [_make_tariff_opt(15, "Посетитель", "delegate", 80000.0)], rrf_score=0.030,
            ),
        ]

        primary, alternatives = build_bundles(candidates, profile)
        self.assertIsNotNone(primary)
        assert primary is not None
        self.assertEqual(len(primary.candidates), 3)
        self.assertEqual(primary.free_tariff_count, 0)
        self.assertEqual({c.event.id for c in primary.candidates}, {3, 4, 5})
        self.assertTrue(all((t.price or 0.0) > 0.0 for t in primary.chosen_tariffs))
        self.assertEqual({c.event.id for c, _ in alternatives}, {1, 2})

    def test_04_paid_priority_uses_2_paid_plus_1_free_when_only_2_paid_exist(self) -> None:
        profile = ClientQueryExtracted(
            total_budget_max=300000.0,
            target_events_count=3,
            required_roles=["delegate"],
            min_speaker_events=0,
            themes_keywords=["строительство"],
            semantic_search_query="форумы по строительству",
        )
        candidates = [
            _make_candidate(
                1, "Платный Форум A", datetime.date(2026, 12, 1),
                [_make_tariff_opt(21, "Посетитель", "delegate", 60000.0)], rrf_score=0.032,
            ),
            _make_candidate(
                2, "Платный Форум B", datetime.date(2026, 12, 5),
                [_make_tariff_opt(22, "Посетитель", "delegate", 75000.0)], rrf_score=0.031,
            ),
            _make_candidate(
                3, "Бесплатная Выставка Топ", datetime.date(2026, 12, 9),
                [_make_tariff_opt(23, "Бесплатно", "delegate", 0.0)], rrf_score=0.042,
            ),
            _make_candidate(
                4, "Бесплатная Выставка Вторая", datetime.date(2026, 12, 13),
                [_make_tariff_opt(24, "Бесплатно", "delegate", 0.0)], rrf_score=0.035,
            ),
        ]

        primary, alternatives = build_bundles(candidates, profile)
        self.assertIsNotNone(primary)
        assert primary is not None
        self.assertEqual(len(primary.candidates), 3)
        self.assertEqual(primary.free_tariff_count, 1)
        self.assertEqual({c.event.id for c in primary.candidates}, {1, 2, 3})
        self.assertEqual([c.event.id for c, _ in alternatives], [4])

    def test_05_mixed_free_delegate_paid_speaker_event_behavior(self) -> None:
        mixed_cand = _make_candidate(
            10,
            "Смешанный Форум (бесплатный вход / платный спикер)",
            datetime.date(2026, 12, 2),
            [
                _make_tariff_opt(101, "Посетитель", "delegate", 0.0),
                _make_tariff_opt(102, "Спикер", "speaker", 90000.0),
            ],
            rrf_score=0.045,
        )
        paid_cands = [
            _make_candidate(
                11, "Платный Форум 1", datetime.date(2026, 12, 6),
                [_make_tariff_opt(111, "Посетитель", "delegate", 50000.0)], rrf_score=0.033,
            ),
            _make_candidate(
                12, "Платный Форум 2", datetime.date(2026, 12, 10),
                [_make_tariff_opt(121, "Посетитель", "delegate", 60000.0)], rrf_score=0.032,
            ),
            _make_candidate(
                13, "Платный Форум 3", datetime.date(2026, 12, 14),
                [_make_tariff_opt(131, "Посетитель", "delegate", 70000.0)], rrf_score=0.031,
            ),
        ]

        # 1. При запросе спикера смешанное событие входит в primary_bundle как платное (90 000 ₽)
        speaker_profile = ClientQueryExtracted(
            total_budget_max=300000.0,
            target_events_count=3,
            required_roles=["delegate", "speaker"],
            min_speaker_events=1,
            themes_keywords=["строительство"],
            semantic_search_query="строительный форум с выступлением спикера",
        )
        primary_sp, _ = build_bundles([mixed_cand, *paid_cands], speaker_profile)
        self.assertIsNotNone(primary_sp)
        assert primary_sp is not None
        self.assertEqual(primary_sp.free_tariff_count, 0)
        self.assertEqual(primary_sp.matched_speaker_count, 1)
        chosen_map = {c.event.id: t for c, t in zip(primary_sp.candidates, primary_sp.chosen_tariffs)}
        self.assertIn(10, chosen_map)
        self.assertEqual(chosen_map[10].participation_role, "speaker")
        self.assertEqual(chosen_map[10].price, 90000.0)

        # 2. При запросе только посетителя и наличии 3 платных событий смешанное (0 ₽) уходит в alternative_items
        delegate_only_profile = ClientQueryExtracted(
            total_budget_max=300000.0,
            target_events_count=3,
            required_roles=["delegate"],
            min_speaker_events=0,
            themes_keywords=["строительство"],
            semantic_search_query="строительный форум для посетителя",
        )
        primary_del, alternatives_del = build_bundles([mixed_cand, *paid_cands], delegate_only_profile)
        self.assertIsNotNone(primary_del)
        assert primary_del is not None
        self.assertEqual(primary_del.free_tariff_count, 0)
        self.assertEqual({c.event.id for c in primary_del.candidates}, {11, 12, 13})
        self.assertEqual([c.event.id for c, _ in alternatives_del], [10])
        self.assertEqual(alternatives_del[0][1].price, 0.0)

    async def test_06_alternatives_persisted_after_match_and_restored_in_workspace(self) -> None:
        store = _InMemoryV2Store()
        mgr = User(id=1, email="mgr@skart.ru", password_hash="x", full_name="Менеджер")
        client = Client(id=1, manager_id=1, company_name="ГК ТестСтрой", raw_manager_notes="Нужны 2 форума")
        store.put(mgr)
        store.put(client)

        scored_cands: list[ScoredEventCandidate] = []
        for idx, price in enumerate((50000.0, 60000.0, 70000.0, 80000.0), start=1):
            ev = _make_event(idx, f"Строительный Форум {idx}", start_date=datetime.date(2026, 12, idx * 3))
            tar_orm = EventTariff(
                id=100 + idx,
                event_id=idx,
                tariff_name="Посетитель",
                participation_role="delegate",
                base_price=price,
                is_vat_included=True,
                included_benefits="Доступ к деловой программе",
            )
            store.put(ev)
            store.put(tar_orm)
            t_opt = _make_tariff_opt(100 + idx, "Посетитель", "delegate", price)
            scored_cands.append(
                ScoredEventCandidate(
                    event=ev,
                    rrf_score=0.040 - idx * 0.002,
                    all_tariffs=[t_opt],
                    priced_tariffs=[t_opt],
                )
            )

        override_profile = ClientQueryExtracted(
            cities=["Москва"],
            total_budget_max=200000.0,
            target_events_count=2,
            required_roles=["delegate"],
            min_speaker_events=0,
            themes_keywords=["строительство"],
            semantic_search_query="строительный форум",
        )
        session = _FakeV2AsyncSession(store)

        with (
            patch.object(matcher_pkg, "get_scored_candidates", new=AsyncMock(return_value=scored_cands)),
            patch.object(
                matcher_pkg,
                "generate_pitch_and_rationales",
                new=AsyncMock(
                    return_value=(
                        {1: "Обоснование 1", 2: "Обоснование 2", 3: "Альт 3", 4: "Альт 4"},
                        "Готовое письмо КП",
                    )
                ),
            ),
        ):
            match_resp = await run_client_matching_pipeline(
                session,  # type: ignore[arg-type]
                client_id=1,
                payload=MatchRequestIn(
                    raw_manager_notes="Нужны 2 строительных форума в Москве",
                    override_profile=override_profile,
                ),
            )

        self.assertIsNotNone(match_resp.primary_bundle)
        assert match_resp.primary_bundle is not None
        self.assertEqual(len(match_resp.primary_bundle.items), 2)
        self.assertEqual(len(match_resp.alternative_items), 2)

        # Проверяем сохранение bundle_group=1 и bundle_group=2 в selection_items
        g1 = [it for it in store.selection_items.values() if it.bundle_group == 1]
        g2 = [it for it in store.selection_items.values() if it.bundle_group == 2]
        self.assertEqual(len(g1), 2)
        self.assertEqual(len(g2), 2)

        # Повторный вызов GET /api/manager/clients/1/workspace восстанавливает primary_bundle и alternative_items
        async def _override_session():
            yield _FakeV2AsyncSession(store)

        app.dependency_overrides[get_current_manager] = lambda: mgr
        app.dependency_overrides[get_async_session] = _override_session
        try:
            http_client = TestClient(app)
            ws_res = http_client.get("/api/manager/clients/1/workspace")
            self.assertEqual(ws_res.status_code, 200, ws_res.text)
            ws_data = ws_res.json()
            sel_data = ws_data["selection"]
            self.assertIsNotNone(sel_data)
            self.assertEqual(sel_data["selection_id"], match_resp.selection_id)
            self.assertEqual(
                [it["event_id"] for it in sel_data["primary_bundle"]["items"]],
                [it.event_id for it in match_resp.primary_bundle.items],
            )
            self.assertEqual(
                sel_data["primary_bundle"]["total_price"],
                match_resp.primary_bundle.total_price,
            )
            self.assertEqual(
                [it["event_id"] for it in sel_data["alternative_items"]],
                [it.event_id for it in match_resp.alternative_items],
            )
        finally:
            app.dependency_overrides.clear()


class TestV2ProfilerAccuracy(unittest.IsolatedAsyncioTestCase):
    """Кейсы 7-8: детерминированная кросс-проверка разрядности бюджета и маппинг «Посетитель» -> delegate."""

    async def test_07_profiler_crosschecks_power_of_10_budget_errors(self) -> None:
        raw_notes = "Нужны 3 строительных форума в Москве в декабре, бюджет 400 тыс рублей."
        for buggy_budget in (40000.0, 4000.0, 400.0):
            with self.subTest(buggy_budget=buggy_budget):
                mock_llm = MagicMock()
                mock_llm.chat.completions.create = AsyncMock(
                    return_value=ClientQueryExtracted(
                        cities=["Москва"],
                        total_budget_max=buggy_budget,
                        budget_is_assumed=False,
                        target_events_count=3,
                        required_roles=["delegate"],
                        themes_keywords=["строительство"],
                        semantic_search_query="строительные форумы в Москве",
                    )
                )
                with (
                    patch.object(profiler_pkg.settings, "LLM_API_KEY", "test-key"),
                    patch.object(profiler_pkg, "structured_llm_client", new=mock_llm),
                ):
                    result = await extract_client_profile(raw_notes)

                self.assertEqual(result.total_budget_max, 400000.0)
                self.assertFalse(result.budget_is_assumed)
                self.assertEqual(result.profile_source, "llm")

    def test_08_profiler_maps_visitor_to_delegate_role(self) -> None:
        today = datetime.date(2026, 11, 1)
        for note in (
            "Ищем 2 форума по КРТ в Москве, клиент хочет пойти как посетитель, бюджет 250 тыс.",
            "Интересует участие посетителем на строительной конференции в Казани, до 200 тыс.",
        ):
            with self.subTest(note=note):
                prof = extract_profile_heuristic(note, today=today)
                self.assertEqual(prof.required_roles, ["delegate"])
                self.assertEqual(prof.min_speaker_events, 0)

        prof_combo = extract_profile_heuristic(
            "Хотим пойти посетителем на 2 форума и выступить спикером на 1 мероприятии по строительству, бюджет 400 тыс.",
            today=today,
        )
        self.assertIn("delegate", prof_combo.required_roles)
        self.assertIn("speaker", prof_combo.required_roles)
        self.assertGreaterEqual(prof_combo.min_speaker_events, 1)


class TestV2PdfStorageAndTableExtraction(unittest.IsolatedAsyncioTestCase):
    """Кейсы 9-13: привязка event_id, SHA-256 идемпотентность, JWT/IDOR/path traversal, TTL 90d, find_tables()."""

    def test_09_upload_pdf_with_explicit_event_id_enriches_target_and_saves_document(self) -> None:
        store = _InMemoryV2Store()
        mgr = User(id=1, email="mgr@skart.ru", password_hash="x", full_name="Менеджер")
        target_ev = _make_event(
            501,
            "Московский Строительный Форум 2026",
            start_date=datetime.date(2026, 12, 10),
            data_status="needs_enrichment",
            is_active=False,
        )
        store.put(mgr)
        store.put(target_ev)

        pdf_doc = fitz.open()
        page = pdf_doc.new_page()
        page.insert_htmlbox(
            fitz.Rect(40, 40, 550, 780),
            "<p>Брошюра партнёра. Тариф Посетитель — 55 000 руб. с НДС. "
            + "Деловая программа для застройщиков и проектных бюро. " * 12
            + "</p>",
        )
        pdf_bytes = pdf_doc.tobytes()
        pdf_doc.close()

        # LLM возвращает полностью другое название, но явный event_id=501 обязан обогатить именно 501 без дубля!
        different_title_schema = EventIngestionSchema(
            canonical_title="Совершенно Другое Название Из PDF 2026",
            event_format="forum",
            city="Санкт-Петербург",
            country="Россия",
            is_online=False,
            start_date=datetime.date(2026, 12, 18),
            end_date=datetime.date(2026, 12, 19),
            summary=_long_summary("Обновлённое описание из PDF"),
            themes=["КРТ", "строительство"],
            full_regulation_markdown=_long_regulation("Обновлённый регламент из PDF"),
            tariffs=[
                TariffExtracted(
                    tariff_name="Посетитель",
                    participation_role="delegate",
                    base_price=55000.0,
                    is_vat_included=True,
                    included_benefits="Доступ на все деловые сессии форума",
                )
            ],
            faq_cache=[],
        )

        async def _override_session():
            yield _FakeV2AsyncSession(store)

        app.dependency_overrides[get_current_manager] = lambda: mgr
        app.dependency_overrides[get_async_session] = _override_session

        mock_find_dup = AsyncMock(return_value=None)
        try:
            with (
                tempfile.TemporaryDirectory() as tmp_dir,
                patch.object(pdf_storage_module.settings, "PDF_STORAGE_DIR", tmp_dir),
                patch.object(manager_module.settings, "SCRAPER_MAX_PDF_BYTES", 15 * 1024 * 1024),
                patch(
                    "app.services.scraper.ingestion._extract_structured_event_via_llm",
                    new=AsyncMock(return_value=different_title_schema),
                ),
                patch.object(scraper_pkg, "get_embedding", new=AsyncMock(return_value=[0.1] * 1024)),
                patch.object(scraper_pkg, "find_duplicate_event", new=mock_find_dup),
                patch.object(scraper_pkg, "invalidate_rag_cache", new=AsyncMock()),
                patch("app.services.scraper.ingestion._sync_event_chunks", new=AsyncMock()),
            ):
                http_client = TestClient(app)
                res = http_client.post(
                    "/api/manager/events/upload-pdf",
                    data={"event_id": "501"},
                    files={"file": ("price_brochure.pdf", pdf_bytes, "application/pdf")},
                )
                self.assertEqual(res.status_code, 200, res.text)
                body = res.json()
                self.assertEqual(body["event_id"], 501)
                self.assertEqual(body["data_status"], "ready")
                self.assertEqual(body["tariffs_count"], 1)

                # Дубль Event не создан, find_duplicate_event вообще не вызывался
                self.assertEqual(list(store.events.keys()), [501])
                self.assertEqual(mock_find_dup.await_count, 0)
                self.assertEqual(store.events[501].canonical_title, "Московский Строительный Форум 2026")
                self.assertEqual(store.events[501].data_status, "ready")

                # EventDocument создан и физически записан на диск
                self.assertEqual(len(store.documents), 1)
                saved_doc = next(iter(store.documents.values()))
                self.assertEqual(saved_doc.event_id, 501)
                self.assertEqual(saved_doc.original_filename, "price_brochure.pdf")
                disk_path = resolve_document_disk_path(saved_doc)
                self.assertIsNotNone(disk_path)
                assert disk_path is not None
                self.assertTrue(disk_path.is_file())
                self.assertEqual(disk_path.read_bytes(), pdf_bytes)
        finally:
            app.dependency_overrides.clear()

    async def test_10_reuploading_identical_pdf_is_idempotent_on_disk_and_db(self) -> None:
        store = _InMemoryV2Store()
        session = _FakeV2AsyncSession(store)
        sample_pdf = b"%PDF-1.4\n% identical payload for sha256 dedup test\n%%EOF"

        with (
            tempfile.TemporaryDirectory() as tmp_dir,
            patch.object(pdf_storage_module.settings, "PDF_STORAGE_DIR", tmp_dir),
        ):
            doc1 = await save_event_pdf_document(
                session,  # type: ignore[arg-type]
                event_id=501,
                original_filename="brochure_v1.pdf",
                pdf_bytes=sample_pdf,
                uploaded_by_user_id=1,
            )
            doc2 = await save_event_pdf_document(
                session,  # type: ignore[arg-type]
                event_id=501,
                original_filename="brochure_copy.pdf",
                pdf_bytes=sample_pdf,
                uploaded_by_user_id=1,
            )

            self.assertEqual(doc1.id, doc2.id)
            self.assertEqual(doc1.storage_path, doc2.storage_path)
            self.assertEqual(len(store.documents), 1)
            files_on_disk = await asyncio.to_thread(lambda: list(Path(tmp_dir).rglob("*.pdf")))
            self.assertEqual(len(files_on_disk), 1)

    def test_11_download_event_document_auth_idor_and_path_traversal(self) -> None:
        store = _InMemoryV2Store()
        mgr = User(id=1, email="mgr@skart.ru", password_hash="x", full_name="Менеджер")
        store.put(mgr)

        pdf_bytes = b"%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF"

        with tempfile.TemporaryDirectory() as outer_dir:
            storage_root = Path(outer_dir) / "pdfs"
            storage_root.mkdir(parents=True, exist_ok=True)
            # Создаём файл-приманку за пределами корня PDF_STORAGE_DIR для проверки path traversal
            (Path(outer_dir) / "secret.pdf").write_bytes(b"%PDF-1.4 SECRET")

            valid_rel = "501/real_doc.pdf"
            valid_file = storage_root / valid_rel
            valid_file.parent.mkdir(parents=True, exist_ok=True)
            valid_file.write_bytes(pdf_bytes)

            valid_doc = EventDocument(
                id=1,
                event_id=501,
                original_filename="brochure.pdf",
                content_type="application/pdf",
                storage_path=valid_rel,
                file_size_bytes=len(pdf_bytes),
                sha256="a" * 64,
                uploaded_by_user_id=1,
            )
            traversal_doc = EventDocument(
                id=2,
                event_id=501,
                original_filename="evil.pdf",
                content_type="application/pdf",
                storage_path="../secret.pdf",
                file_size_bytes=15,
                sha256="b" * 64,
                uploaded_by_user_id=1,
            )
            store.put(valid_doc)
            store.put(traversal_doc)

            async def _override_session():
                yield _FakeV2AsyncSession(store)

            # НЕ переопределяем get_current_manager, чтобы реально проверить JWT-валидацию и 401!
            app.dependency_overrides[get_async_session] = _override_session
            token = create_access_token({"sub": str(mgr.id)})
            auth_headers = {"Authorization": f"Bearer {token}"}

            try:
                with (
                    patch.object(pdf_storage_module.settings, "PDF_STORAGE_DIR", str(storage_root)),
                    patch.object(security_module.settings, "ENVIRONMENT", "prod"),
                    patch.object(security_module.settings, "ALLOW_DEMO_AUTH_BYPASS", False),
                ):
                    # Прямая проверка resolve_document_disk_path на path traversal
                    with self.assertRaises(ValueError):
                        resolve_document_disk_path(traversal_doc)

                    http_client = TestClient(app)

                    # 1. Валидный JWT + свой event_id -> 200 + %PDF
                    res_ok = http_client.get(
                        "/api/manager/events/501/documents/1",
                        headers=auth_headers,
                    )
                    self.assertEqual(res_ok.status_code, 200, res_ok.text)
                    self.assertEqual(res_ok.headers["content-type"], "application/pdf")
                    self.assertTrue(res_ok.content.startswith(b"%PDF"))
                    self.assertEqual(res_ok.content, pdf_bytes)

                    # 2. Без JWT -> 401
                    res_401 = http_client.get("/api/manager/events/501/documents/1")
                    self.assertEqual(res_401.status_code, 401)

                    # 3. Чужой event_id (IDOR) -> 404
                    res_404 = http_client.get(
                        "/api/manager/events/999/documents/1",
                        headers=auth_headers,
                    )
                    self.assertEqual(res_404.status_code, 404)

                    # 4. Path traversal (`../secret.pdf`) -> 400
                    res_400 = http_client.get(
                        "/api/manager/events/501/documents/2",
                        headers=auth_headers,
                    )
                    self.assertEqual(res_400.status_code, 400)
            finally:
                app.dependency_overrides.clear()

    async def test_12_cleanup_expired_event_pdfs_removes_old_files_preserves_recent_and_db_records(self) -> None:
        store = _InMemoryV2Store()
        today = datetime.date(2026, 11, 30)

        old_ev = _make_event(
            601,
            "Прошедший Строительный Форум",
            start_date=today - datetime.timedelta(days=125),
            end_date=today - datetime.timedelta(days=120),
        )
        old_tariff = EventTariff(
            id=6001,
            event_id=601,
            tariff_name="Посетитель",
            participation_role="delegate",
            base_price=75000.0,
            is_vat_included=True,
        )
        recent_ev = _make_event(
            602,
            "Предстоящий Строительный Форум",
            start_date=today + datetime.timedelta(days=10),
            end_date=today + datetime.timedelta(days=12),
        )
        recent_tariff = EventTariff(
            id=6002,
            event_id=602,
            tariff_name="Посетитель",
            participation_role="delegate",
            base_price=55000.0,
            is_vat_included=True,
        )
        for obj in (old_ev, old_tariff, recent_ev, recent_tariff):
            store.put(obj)

        session = _FakeV2AsyncSession(store)
        old_pdf_bytes = b"%PDF-1.4 OLD ARCHIVE BROCHURE\n%%EOF"
        recent_pdf_bytes = b"%PDF-1.4 RECENT ACTIVE BROCHURE\n%%EOF"

        with (
            tempfile.TemporaryDirectory() as tmp_dir,
            patch.object(pdf_storage_module.settings, "PDF_STORAGE_DIR", tmp_dir),
            patch.object(pdf_storage_module, "today_local", return_value=today),
        ):
            old_doc = await save_event_pdf_document(
                session,  # type: ignore[arg-type]
                event_id=601,
                original_filename="old.pdf",
                pdf_bytes=old_pdf_bytes,
                uploaded_by_user_id=1,
            )
            recent_doc = await save_event_pdf_document(
                session,  # type: ignore[arg-type]
                event_id=602,
                original_filename="recent.pdf",
                pdf_bytes=recent_pdf_bytes,
                uploaded_by_user_id=1,
            )
            old_disk_path = resolve_document_disk_path(old_doc)
            recent_disk_path = resolve_document_disk_path(recent_doc)
            assert old_disk_path is not None and recent_disk_path is not None

            cleaned = await cleanup_expired_event_pdfs(session, retention_days=90)  # type: ignore[arg-type]

            self.assertEqual(cleaned, 1)
            # Старый PDF удалён с диска, проставлены storage_path=None и file_deleted_at
            self.assertIsNone(old_doc.storage_path)
            self.assertIsNotNone(old_doc.file_deleted_at)
            self.assertFalse(await asyncio.to_thread(old_disk_path.exists))

            # Недавний/предстоящий PDF НЕ тронут
            self.assertIsNotNone(recent_doc.storage_path)
            self.assertIsNone(recent_doc.file_deleted_at)
            self.assertTrue(await asyncio.to_thread(recent_disk_path.is_file))
            self.assertEqual(await asyncio.to_thread(recent_disk_path.read_bytes), recent_pdf_bytes)

            # Сама запись Event, её тариф и регламент в БД полностью сохранены
            self.assertIn(601, store.events)
            self.assertIn(6001, store.tariffs)
            self.assertEqual(store.tariffs[6001].base_price, 75000.0)
            self.assertIn("Программа Прошедший Строительный Форум", store.events[601].full_regulation_markdown or "")

    def test_13_pdf_table_extraction_preserves_markdown_table_and_prices(self) -> None:
        doc = fitz.open()
        page = doc.new_page(width=595, height=842)
        table_html = """
        <style>
          body { font-family: sans-serif; font-size: 11pt; }
          table { border-collapse: collapse; width: 100%; }
          th, td { border: 1px solid #000000; padding: 6px; text-align: left; }
        </style>
        <h3>Прайс-лист тарифов участия в Строительном Форуме 2026</h3>
        <table>
          <tr>
            <th>Тариф</th>
            <th>Роль</th>
            <th>Стоимость</th>
            <th>НДС</th>
          </tr>
          <tr>
            <td>Посетитель Стандарт</td>
            <td>delegate</td>
            <td>45 000 руб.</td>
            <td>с НДС</td>
          </tr>
          <tr>
            <td>Спикер Деловой Программы</td>
            <td>speaker</td>
            <td>180 000 руб.</td>
            <td>+ НДС</td>
          </tr>
          <tr>
            <td>Экспонент Стенд 12 м2</td>
            <td>sponsor</td>
            <td>350 000 руб.</td>
            <td>с НДС</td>
          </tr>
        </table>
        """
        page.insert_htmlbox(fitz.Rect(36, 36, 559, 500), table_html)
        pdf_bytes = doc.tobytes()
        doc.close()

        extracted_text, _ = extract_relevant_pdf_text_sync(pdf_bytes)

        self.assertIn("--- ТАБЛИЦЫ PDF (стр. 1) ---", extracted_text)
        table_section = extracted_text.split("--- ТАБЛИЦЫ PDF (стр. 1) ---", 1)[1]
        self.assertIn("|", table_section)
        self.assertIn("---", table_section)
        self.assertIn("45 000", table_section)
        self.assertIn("180 000", table_section)
        self.assertIn("350 000", table_section)
        self.assertIn("Посетитель", table_section)
        self.assertIn("Спикер", table_section)


class TestV2ManualCrudAndScraperDomain(unittest.TestCase):
    """Кейсы 14-16: POST /events/manual, PATCH /events/{id}, инвалидация RAG-кэша, 5 источников и pre-filter."""

    def test_14_manual_event_create_computes_completeness_status_and_vat(self) -> None:
        store = _InMemoryV2Store()
        mgr = User(id=1, email="mgr@skart.ru", password_hash="x", full_name="Менеджер")
        store.put(mgr)

        async def _override_session():
            yield _FakeV2AsyncSession(store)

        app.dependency_overrides[get_current_manager] = lambda: mgr
        app.dependency_overrides[get_async_session] = _override_session

        try:
            with (
                patch.object(workspace_module, "get_embedding", new=AsyncMock(return_value=[0.1] * 1024)),
                patch.object(workspace_module, "_sync_event_chunks", new=AsyncMock()),
            ):
                http_client = TestClient(app)

                # 1. Полная карточка с ценой без НДС (is_vat_included=False -> ×1.2 = 120 000 ₽) -> ready, missing=0
                res_ready = http_client.post(
                    "/api/manager/events/manual",
                    json={
                        "canonical_title": "Ручной Строительный Форум 2026",
                        "event_format": "forum",
                        "city": "г. Москва",
                        "is_online": False,
                        "venue": "ЦВК Экспоцентр",
                        "start_date": "2026-12-10",
                        "end_date": "2026-12-11",
                        "summary": _long_summary("Ручной Строительный Форум 2026"),
                        "full_regulation_markdown": _long_regulation("Ручной Строительный Форум 2026"),
                        "themes": ["строительство", "КРТ"],
                        "source_urls": ["https://manual-forum.example.ru/"],
                        "tariffs": [
                            {
                                "tariff_name": "Посетитель Бизнес",
                                "participation_role": "delegate",
                                "price": 100000.0,
                                "is_vat_included": False,
                                "included_benefits": "Доступ на все сессии",
                            }
                        ],
                    },
                )
                self.assertEqual(res_ready.status_code, 201, res_ready.text)
                ready_body = res_ready.json()
                self.assertEqual(ready_body["data_status"], "ready")
                self.assertEqual(ready_body["missing_fields_count"], 0)
                self.assertEqual(ready_body["missing_fields_labels"], [])
                self.assertEqual(ready_body["city"], "Москва")
                self.assertEqual(len(ready_body["tariffs"]), 1)
                self.assertEqual(ready_body["tariffs"][0]["price"], 120000.0)
                self.assertTrue(ready_body["tariffs"][0]["is_vat_included"])
                self.assertTrue(store.events[ready_body["event_id"]].is_active)

                # 2. Неполная карточка без числовых цен -> needs_enrichment, is_active=False, missing_fields_count > 0
                res_incomplete = http_client.post(
                    "/api/manager/events/manual",
                    json={
                        "canonical_title": "Форум Без Цены 2026",
                        "event_format": "conference",
                        "city": "Казань",
                        "is_online": False,
                        "start_date": "2026-12-15",
                        "end_date": "2026-12-15",
                        "summary": "Короткое описание без деталей.",
                        "full_regulation_markdown": "Короткий регламент.",
                        "themes": [],
                        "source_urls": [],
                        "tariffs": [
                            {
                                "tariff_name": "По запросу",
                                "participation_role": "sponsor",
                                "price": None,
                                "is_vat_included": True,
                            }
                        ],
                    },
                )
                self.assertEqual(res_incomplete.status_code, 201, res_incomplete.text)
                inc_body = res_incomplete.json()
                self.assertEqual(inc_body["data_status"], "needs_enrichment")
                self.assertGreaterEqual(inc_body["missing_fields_count"], 4)
                self.assertIn("Нет тарифов с известной стоимостью", inc_body["missing_fields_labels"])
                self.assertFalse(store.events[inc_body["event_id"]].is_active)
        finally:
            app.dependency_overrides.clear()

    def test_15_patch_event_updates_fields_tariffs_recalculates_status_and_invalidates_rag_cache(self) -> None:
        store = _InMemoryV2Store()
        mgr = User(id=1, email="mgr@skart.ru", password_hash="x", full_name="Менеджер")
        ev = Event(
            id=701,
            canonical_title="Черновой Форум 2026",
            normalized_title="черновой форум 2026",
            event_format="forum",
            city="Москва",
            is_online=False,
            venue=None,
            start_date=datetime.date(2026, 12, 20),
            end_date=datetime.date(2026, 12, 21),
            summary="Короткое черновиковое описание.",
            full_regulation_markdown="Короткий регламент.",
            themes=[],
            source_urls=[],
            data_status="needs_enrichment",
            is_active=False,
            missing_data_warnings=["no_priced_tariffs", "summary_too_short"],
        )
        t_keep = EventTariff(
            id=7001,
            event_id=701,
            tariff_name="Посетитель",
            participation_role="delegate",
            base_price=None,
            is_vat_included=True,
        )
        t_delete = EventTariff(
            id=7002,
            event_id=701,
            tariff_name="Устаревший тариф",
            participation_role="sponsor",
            base_price=None,
            is_vat_included=True,
        )
        for obj in (mgr, ev, t_keep, t_delete):
            store.put(obj)

        async def _override_session():
            yield _FakeV2AsyncSession(store)

        app.dependency_overrides[get_current_manager] = lambda: mgr
        app.dependency_overrides[get_async_session] = _override_session
        mock_invalidate_rag = AsyncMock()

        try:
            with (
                patch.object(workspace_module, "get_embedding", new=AsyncMock(return_value=[0.2] * 1024)),
                patch.object(workspace_module, "_sync_event_chunks", new=AsyncMock()),
                patch.object(workspace_module, "invalidate_rag_cache", new=mock_invalidate_rag),
            ):
                http_client = TestClient(app)

                # 1. PATCH: заполняем поля, обновляем t_keep, добавляем новый спикерский тариф, удаляем t_delete
                res_patch1 = http_client.patch(
                    "/api/manager/events/701",
                    json={
                        "canonical_title": "Обновлённый Форум КРТ 2026",
                        "venue": "Манеж",
                        "summary": _long_summary("Обновлённый Форум КРТ 2026"),
                        "full_regulation_markdown": _long_regulation("Обновлённый Форум КРТ 2026"),
                        "themes": ["КРТ", "строительство"],
                        "source_urls": ["https://krt-forum.example.ru/"],
                        "tariffs": [
                            {
                                "tariff_id": 7001,
                                "tariff_name": "Посетитель Стандарт",
                                "participation_role": "delegate",
                                "price": 50000.0,
                                "is_vat_included": True,
                            },
                            {
                                "tariff_name": "Спикер Главной Сцены",
                                "participation_role": "speaker",
                                "price": 150000.0,
                                "is_vat_included": True,
                            },
                        ],
                    },
                )
                self.assertEqual(res_patch1.status_code, 200, res_patch1.text)
                body1 = res_patch1.json()
                self.assertEqual(body1["canonical_title"], "Обновлённый Форум КРТ 2026")
                self.assertEqual(body1["data_status"], "ready")
                self.assertEqual(body1["missing_fields_count"], 0)
                self.assertEqual(len(body1["tariffs"]), 2)
                self.assertNotIn(7002, store.tariffs)
                self.assertEqual(store.tariffs[7001].base_price, 50000.0)
                self.assertTrue(store.events[701].is_active)
                self.assertEqual(mock_invalidate_rag.await_count, 1)
                self.assertEqual(mock_invalidate_rag.await_args.args[1], 701)

                # 2. PATCH: убираем все цены -> статус пересчитывается обратно в needs_enrichment, кэш снова сброшен
                res_patch2 = http_client.patch(
                    "/api/manager/events/701",
                    json={
                        "tariffs": [
                            {
                                "tariff_id": 7001,
                                "tariff_name": "Посетитель (уточняется)",
                                "participation_role": "delegate",
                                "price": None,
                                "is_vat_included": True,
                            }
                        ]
                    },
                )
                self.assertEqual(res_patch2.status_code, 200, res_patch2.text)
                body2 = res_patch2.json()
                self.assertEqual(body2["data_status"], "needs_enrichment")
                self.assertGreaterEqual(body2["missing_fields_count"], 1)
                self.assertIn("Нет тарифов с известной стоимостью", body2["missing_fields_labels"])
                self.assertFalse(store.events[701].is_active)
                self.assertEqual(mock_invalidate_rag.await_count, 2)
        finally:
            app.dependency_overrides.clear()

    def test_16_customer_sources_registry_and_domain_prefilter(self) -> None:
        keys = {src.source_key for src in CUSTOMER_SOURCES_REGISTRY}
        self.assertEqual(len(CUSTOMER_SOURCES_REGISTRY), 5)
        self.assertEqual(
            keys,
            {"expomap_construction", "architime", "archi_ru", "helpinver", "votkuda"},
        )
        for deleted_key in ("expomap_design", "design_mate", "archdaily", "archdialog"):
            self.assertNotIn(deleted_key, keys)

        # Pre-filter отсекает интерьер, мебель, декор и медицину
        for offtopic in (
            "Выставка интерьерного дизайна и декора 2026",
            "Международный мебельный салон в Москве",
            "Форум эстетической медицины и стоматологии",
            "Конференция фармацевтической отрасли",
        ):
            with self.subTest(offtopic=offtopic):
                self.assertTrue(_is_obvious_b2c(offtopic))

        # Pre-filter пропускает строительство, архитектуру, девелопмент и градостроительство
        for target_domain in (
            "Международный строительный форум и выставка КРТ 2026",
            "Конференция архитекторов и проектных бюро по BIM-моделированию",
            "Деловой саммит застройщиков и девелоперов коммерческой недвижимости",
            "Форум фасадных систем, кровли и инженерной инфраструктуры",
        ):
            with self.subTest(target_domain=target_domain):
                self.assertFalse(_is_obvious_b2c(target_domain))

        # Сквозная проверка на discovery-адаптере votkuda (b2b_filter_enabled=True)
        votkuda = next(s for s in CUSTOMER_SOURCES_REGISTRY if s.source_key == "votkuda")
        html = """
        <html><body>
          <article><h3><a href="/event/interior-decor/">Салон интерьера и декора</a></h3></article>
          <article><h3><a href="/event/mebel-expo/">Выставка мебели 2026</a></h3></article>
          <article><h3><a href="/event/med-forum/">Форум медицины и стоматологии</a></h3></article>
          <article><h3><a href="/event/stroy-krt/">Строительный форум КРТ и архитектуры</a></h3></article>
        </body></html>
        """
        discovery = extract_discovery_candidates(html, votkuda)
        self.assertEqual(discovery.rejected_b2c, 3)
        self.assertEqual(
            [c.url for c in discovery.candidates],
            ["https://votkuda.ru/event/stroy-krt/"],
        )


if __name__ == "__main__":
    unittest.main()
