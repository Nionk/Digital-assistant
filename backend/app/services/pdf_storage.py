import asyncio
import datetime
import hashlib
import logging
import os
import re
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.timeutils import today_local
from app.models.models import Event, EventDocument

logger = logging.getLogger(__name__)

_CONTROL_AND_UNSAFE_RE = re.compile(r"[\x00-\x1f\x7f/\\:*?\"<>|]+")
_MAX_FILENAME_LENGTH = 200


def _sanitize_filename(raw_name: str) -> str:
    """
    Возвращает безопасное имя файла: без компонентов пути ('/', '\\', '..'),
    управляющих символов, длиной не более 200 символов (дефолт 'document.pdf').
    """
    if not raw_name:
        return "document.pdf"

    leaf = raw_name.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = _CONTROL_AND_UNSAFE_RE.sub("_", leaf)
    while ".." in cleaned:
        cleaned = cleaned.replace("..", ".")
    cleaned = cleaned.strip(" .")
    if not cleaned:
        return "document.pdf"

    if len(cleaned) > _MAX_FILENAME_LENGTH:
        dot_idx = cleaned.rfind(".")
        if 0 < dot_idx < len(cleaned) - 1 and (len(cleaned) - dot_idx) <= 10:
            ext = cleaned[dot_idx:]
            stem = cleaned[: _MAX_FILENAME_LENGTH - len(ext)].rstrip(" .")
            cleaned = f"{stem}{ext}" if stem else f"document{ext}"
        else:
            cleaned = cleaned[:_MAX_FILENAME_LENGTH].rstrip(" .")

    return cleaned or "document.pdf"


def _get_storage_root() -> Path:
    """Возвращает нормализованный абсолютный путь к корневой директории хранения PDF."""
    return Path(settings.PDF_STORAGE_DIR).resolve()


def resolve_document_disk_path(doc: EventDocument) -> Path | None:
    """
    Возвращает абсолютный путь к PDF-файлу на диске с защитой от path traversal.
    Если файл уже удалён по TTL или storage_path не задан, возвращает None.
    При попытке выхода за пределы PDF_STORAGE_DIR выбрасывает ValueError.
    """
    if not doc.storage_path or doc.file_deleted_at is not None:
        return None

    root = _get_storage_root()
    candidate = (root / doc.storage_path).resolve()
    if not candidate.is_relative_to(root) or candidate == root:
        raise ValueError("Invalid document path")
    return candidate


def _write_pdf_atomic_sync(storage_root: Path, rel_path: str, pdf_bytes: bytes) -> Path:
    """
    Синхронная атомарная запись PDF через временный файл + os.replace.
    Должна вызываться исключительно через await asyncio.to_thread(...).
    """
    root = storage_root.resolve()
    target = (root / rel_path).resolve()
    if not target.is_relative_to(root) or target == root:
        raise ValueError("Invalid target PDF path")

    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target.with_name(f".{target.name}.{uuid.uuid4().hex}.tmp")
    try:
        with open(tmp_path, "wb") as fh:
            fh.write(pdf_bytes)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, target)
    except Exception:
        try:
            if tmp_path.exists():
                tmp_path.unlink()
        except OSError as cleanup_exc:
            logger.warning("Не удалось удалить временный PDF-файл %s: %s", tmp_path, cleanup_exc)
        raise
    return target


def _unlink_and_prune_empty_dir(path: Path, storage_root: Path) -> bool:
    """
    Синхронно удаляет PDF-файл с диска и зачищает опустевшие поддиректории
    внутри storage_root (не удаляя сам storage_root).
    Должна вызываться исключительно через await asyncio.to_thread(...).
    """
    root = storage_root.resolve()
    target = path.resolve()
    if not target.is_relative_to(root) or target == root:
        raise ValueError("Invalid document path")

    deleted = False
    if target.is_file():
        target.unlink()
        deleted = True

    parent = target.parent
    while parent != root and parent.is_relative_to(root):
        try:
            parent.rmdir()
        except OSError:
            break
        parent = parent.parent

    return deleted


async def save_event_pdf_document(
    session: AsyncSession,
    *,
    event_id: int,
    original_filename: str,
    pdf_bytes: bytes,
    uploaded_by_user_id: int | None,
) -> EventDocument:
    """
    Сохраняет PDF-оригинал мероприятия на диск (атомарно через asyncio.to_thread)
    и регистрирует запись EventDocument в БД.
    Идемпотентна по (event_id, sha256): при наличии активного файла с тем же хэшем
    возвращает существующую запись без дублирования на диске.
    """
    if event_id <= 0:
        raise ValueError("Invalid event_id for PDF document storage")

    sha256 = hashlib.sha256(pdf_bytes).hexdigest()

    existing_stmt = (
        select(EventDocument)
        .where(
            EventDocument.event_id == event_id,
            EventDocument.sha256 == sha256,
            EventDocument.storage_path.is_not(None),
            EventDocument.file_deleted_at.is_(None),
        )
        .order_by(EventDocument.id.desc())
        .limit(1)
    )
    existing = (await session.execute(existing_stmt)).scalar_one_or_none()
    if existing is not None:
        try:
            existing_path = resolve_document_disk_path(existing)
        except ValueError:
            logger.warning(
                "Обнаружен некорректный storage_path у документа id=%d события id=%d; будет создан новый файл.",
                existing.id,
                event_id,
            )
            existing_path = None
        if existing_path is not None and await asyncio.to_thread(existing_path.is_file):
            return existing

    storage_root = _get_storage_root()
    rel_path = f"{event_id}/{uuid.uuid4().hex}.pdf"
    written_path = await asyncio.to_thread(_write_pdf_atomic_sync, storage_root, rel_path, pdf_bytes)

    doc = EventDocument(
        event_id=event_id,
        original_filename=_sanitize_filename(original_filename),
        content_type="application/pdf",
        storage_path=rel_path,
        file_size_bytes=len(pdf_bytes),
        sha256=sha256,
        uploaded_by_user_id=uploaded_by_user_id,
    )
    session.add(doc)
    try:
        await session.flush()
    except Exception:
        try:
            await asyncio.to_thread(_unlink_and_prune_empty_dir, written_path, storage_root)
        except (OSError, ValueError) as cleanup_exc:
            logger.warning(
                "Не удалось удалить PDF-файл %s после ошибки сохранения в БД: %s",
                written_path,
                cleanup_exc,
            )
        raise

    return doc


async def delete_document_disk_file(doc: EventDocument) -> bool:
    """Асинхронно удаляет бинарный PDF-файл документа с диска, если он доступен."""
    disk_path = resolve_document_disk_path(doc)
    if disk_path is None:
        return False
    storage_root = _get_storage_root()
    return await asyncio.to_thread(_unlink_and_prune_empty_dir, disk_path, storage_root)


async def cleanup_expired_event_pdfs(
    session: AsyncSession,
    *,
    retention_days: int | None = None,
) -> int:
    """
    Удаляет с диска бинарные PDF-файлы мероприятий, завершившихся более retention_days дней назад
    (Event.end_date < today_local() - retention_days), и проставляет storage_path=None,
    file_deleted_at=now(UTC).
    Карточки событий, тарифы, чанки и регламент в PostgreSQL полностью сохраняются.
    """
    days = retention_days if retention_days is not None else settings.PDF_RETENTION_DAYS
    cutoff = today_local() - datetime.timedelta(days=days)

    stmt = (
        select(EventDocument)
        .join(Event, EventDocument.event_id == Event.id)
        .where(
            EventDocument.storage_path.is_not(None),
            EventDocument.file_deleted_at.is_(None),
            Event.end_date < cutoff,
        )
    )
    docs = list((await session.execute(stmt)).scalars().all())
    if not docs:
        return 0

    storage_root = _get_storage_root()
    now_utc = datetime.datetime.now(datetime.UTC)
    cleaned_count = 0

    for doc in docs:
        try:
            disk_path = resolve_document_disk_path(doc)
        except ValueError as exc:
            logger.error(
                "Пропуск TTL-очистки документа id=%d (event_id=%d): небезопасный путь (%s)",
                doc.id,
                doc.event_id,
                exc,
            )
            continue

        if disk_path is not None:
            try:
                await asyncio.to_thread(_unlink_and_prune_empty_dir, disk_path, storage_root)
            except OSError as exc:
                logger.warning(
                    "Не удалось удалить просроченный PDF %s (doc_id=%d): %s",
                    disk_path,
                    doc.id,
                    exc,
                )
                continue

        doc.storage_path = None
        doc.file_deleted_at = now_utc
        cleaned_count += 1

    if cleaned_count > 0:
        await session.commit()

    return cleaned_count
