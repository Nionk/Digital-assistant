import uuid
from datetime import date, datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func

from app.core.config import settings
from app.core.database import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(255))
    telegram_chat_id: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    clients: Mapped[list["Client"]] = relationship(back_populates="manager")


class Client(Base):
    __tablename__ = "clients"
    id: Mapped[int] = mapped_column(primary_key=True)
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    company_name: Mapped[str] = mapped_column(String(255))
    contact_person: Mapped[str | None] = mapped_column(String(255))
    raw_manager_notes: Mapped[str] = mapped_column(Text)
    extracted_profile: Mapped[dict[str, object]] = mapped_column(JSONB, server_default="{}")
    is_active: Mapped[bool] = mapped_column(
        Boolean, server_default="true", default=True, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    manager: Mapped["User | None"] = relationship(back_populates="clients")
    selections: Mapped[list["Selection"]] = relationship(
        back_populates="client", cascade="all, delete-orphan", passive_deletes=True
    )


class Event(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(primary_key=True)
    canonical_title: Mapped[str] = mapped_column(String(500))
    normalized_title: Mapped[str] = mapped_column(String(500))
    event_format: Mapped[str] = mapped_column(String(100))
    city: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_online: Mapped[bool] = mapped_column(
        Boolean, server_default="false", default=False, nullable=False
    )
    venue: Mapped[str | None] = mapped_column(String(255))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    summary: Mapped[str] = mapped_column(Text)
    full_regulation_markdown: Mapped[str | None] = mapped_column(Text)
    themes: Mapped[list[str]] = mapped_column(ARRAY(String), server_default="{}")
    source_urls: Mapped[list[str]] = mapped_column(JSONB, server_default="[]")

    data_status: Mapped[str] = mapped_column(String(50), server_default="ready", default="ready")
    missing_data_warnings: Mapped[list[str]] = mapped_column(
        ARRAY(String), server_default="{}", default=list
    )

    search_vector: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('russian', coalesce(canonical_title, '') || ' ' || coalesce(summary, ''))",
            persisted=True,
        ),
    )

    summary_embedding: Mapped[list[float] | None] = mapped_column(
        Vector(settings.EMBEDDING_DIM), nullable=True
    )

    __table_args__ = (
        CheckConstraint("city IS NOT NULL OR is_online = true", name="chk_events_city_or_online"),
        Index("idx_events_city_dates", "city", "start_date", postgresql_where=text("is_active = TRUE")),
        Index(
            "idx_events_online",
            "is_online",
            postgresql_where=text("is_active = TRUE AND is_online = TRUE"),
        ),
        Index("idx_events_fts", "search_vector", postgresql_using="gin"),
        Index(
            "idx_events_embedding",
            "summary_embedding",
            postgresql_using="hnsw",
            postgresql_ops={"summary_embedding": "vector_cosine_ops"},
        ),
    )

    is_active: Mapped[bool] = mapped_column(Boolean, server_default="true")
    last_scraped_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    tariffs: Mapped[list["EventTariff"]] = relationship(
        back_populates="event", cascade="all, delete-orphan", passive_deletes=True, lazy="selectin"
    )
    chunks: Mapped[list["EventChunk"]] = relationship(
        back_populates="event", cascade="all, delete-orphan", passive_deletes=True
    )
    documents: Mapped[list["EventDocument"]] = relationship(
        back_populates="event", cascade="all, delete-orphan", passive_deletes=True
    )
    selection_items: Mapped[list["SelectionItem"]] = relationship(
        back_populates="event", cascade="all, delete-orphan", passive_deletes=True
    )


class EventTariff(Base):
    __tablename__ = "event_tariffs"
    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    tariff_name: Mapped[str] = mapped_column(String(255))
    participation_role: Mapped[str] = mapped_column(String(50))
    base_price: Mapped[float | None] = mapped_column(Numeric(12, 2, asdecimal=False))
    is_vat_included: Mapped[bool] = mapped_column(Boolean, server_default="true")

    __table_args__ = (
        Index("idx_tariffs_event_price", "event_id", "base_price"),
    )

    included_benefits: Mapped[str | None] = mapped_column(Text)

    event: Mapped["Event"] = relationship(back_populates="tariffs")


class EventDocument(Base):
    __tablename__ = "event_documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(
        String(100), nullable=False, server_default="application/pdf", default="application/pdf"
    )
    storage_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    uploaded_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    file_deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    __table_args__ = (
        Index("idx_event_documents_event_id", "event_id"),
        Index("idx_event_documents_event_sha256", "event_id", "sha256"),
        Index(
            "idx_event_documents_active_files",
            "event_id",
            postgresql_where=text("storage_path IS NOT NULL AND file_deleted_at IS NULL"),
        ),
    )

    event: Mapped["Event"] = relationship(back_populates="documents")
    uploaded_by: Mapped["User | None"] = relationship()


class EventChunk(Base):
    __tablename__ = "event_chunks"
    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    source_type: Mapped[str] = mapped_column(String(50))
    chunk_index: Mapped[int] = mapped_column(Integer)
    content: Mapped[str] = mapped_column(Text)

    search_vector: Mapped[str] = mapped_column(
        TSVECTOR, Computed("to_tsvector('russian', content)", persisted=True)
    )

    __table_args__ = (
        Index("idx_chunks_event_id", "event_id"),
        Index("idx_chunks_fts", "search_vector", postgresql_using="gin"),
        Index(
            "idx_chunks_embedding",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )

    embedding: Mapped[list[float]] = mapped_column(Vector(settings.EMBEDDING_DIM), nullable=False)

    event: Mapped["Event"] = relationship(back_populates="chunks")


class Selection(Base):
    __tablename__ = "selections"
    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="CASCADE"))
    magic_token: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), unique=True, server_default=func.gen_random_uuid()
    )
    status: Mapped[str] = mapped_column(String(50), server_default="draft")
    generated_pitch_text: Mapped[str | None] = mapped_column(Text)
    total_budget_limit: Mapped[float] = mapped_column(Numeric(12, 2, asdecimal=False))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    client: Mapped["Client"] = relationship(back_populates="selections", lazy="joined")
    items: Mapped[list["SelectionItem"]] = relationship(
        back_populates="selection", cascade="all, delete-orphan", lazy="selectin"
    )
    chat_messages: Mapped[list["ChatMessage"]] = relationship(
        back_populates="selection", cascade="all, delete-orphan", lazy="selectin"
    )


class SelectionItem(Base):
    __tablename__ = "selection_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    selection_id: Mapped[int] = mapped_column(ForeignKey("selections.id", ondelete="CASCADE"))
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    recommended_tariff_id: Mapped[int | None] = mapped_column(
        ForeignKey("event_tariffs.id", ondelete="SET NULL")
    )
    bundle_group: Mapped[int] = mapped_column(Integer, server_default="1")
    ai_rationale: Mapped[str | None] = mapped_column(Text)
    client_reaction: Mapped[str] = mapped_column(String(50), server_default="pending")
    client_comment: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    selection: Mapped["Selection"] = relationship(back_populates="items")
    event: Mapped["Event"] = relationship(back_populates="selection_items", lazy="joined")
    recommended_tariff: Mapped["EventTariff | None"] = relationship(lazy="joined")


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    selection_id: Mapped[int] = mapped_column(ForeignKey("selections.id", ondelete="CASCADE"))
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    reply_to_message_id: Mapped[int | None] = mapped_column(
        ForeignKey("chat_messages.id", ondelete="SET NULL"), nullable=True
    )
    sender_role: Mapped[str] = mapped_column(String(50))
    message_text: Mapped[str] = mapped_column(Text)
    needs_manager_attention: Mapped[bool] = mapped_column(Boolean, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    selection: Mapped["Selection"] = relationship(back_populates="chat_messages")
    event: Mapped["Event"] = relationship(lazy="joined")
    reply_to_message: Mapped["ChatMessage | None"] = relationship(
        "ChatMessage",
        remote_side="ChatMessage.id",
        foreign_keys=[reply_to_message_id],
    )


class LLMCache(Base):
    __tablename__ = "llm_cache"
    cache_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    event_id: Mapped[int | None] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    response_text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    event: Mapped["Event | None"] = relationship()


class ScraperSource(Base):
    __tablename__ = "scraper_sources"

    id: Mapped[int] = mapped_column(primary_key=True)
    source_key: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(255), nullable=False)
    catalog_urls: Mapped[list[str]] = mapped_column(
        JSONB, server_default="[]", default=list, nullable=False
    )
    adapter_type: Mapped[str] = mapped_column(
        String(30), server_default="html_list", default="html_list", nullable=False
    )
    card_url_patterns: Mapped[list[str]] = mapped_column(
        JSONB, server_default="[]", default=list, nullable=False
    )
    exclude_url_patterns: Mapped[list[str]] = mapped_column(
        JSONB, server_default="[]", default=list, nullable=False
    )
    b2b_filter_enabled: Mapped[bool] = mapped_column(
        Boolean, server_default="false", default=False, nullable=False
    )
    russia_online_only: Mapped[bool] = mapped_column(
        Boolean, server_default="true", default=True, nullable=False
    )
    use_jina_reader: Mapped[bool] = mapped_column(
        Boolean, server_default="false", default=False, nullable=False
    )
    encoding: Mapped[str] = mapped_column(
        String(50), server_default="utf-8", default="utf-8", nullable=False
    )
    required_cookies: Mapped[dict[str, str]] = mapped_column(
        JSONB, server_default="{}", default=dict, nullable=False
    )
    max_urls_per_run: Mapped[int] = mapped_column(
        Integer, server_default="10", default=10, nullable=False
    )
    is_enabled: Mapped[bool] = mapped_column(
        Boolean, server_default="true", default=True, nullable=False
    )
    is_builtin: Mapped[bool] = mapped_column(
        Boolean, server_default="false", default=False, nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ScraperSeenUrl(Base):
    __tablename__ = "scraper_seen_urls"

    id: Mapped[int] = mapped_column(primary_key=True)
    url: Mapped[str] = mapped_column(String(1000), unique=True, nullable=False)
    source_key: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    outcome: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    event_id: Mapped[int | None] = mapped_column(
        ForeignKey("events.id", ondelete="SET NULL"), nullable=True
    )
    recheck_attempts: Mapped[int] = mapped_column(
        Integer, server_default="0", default=0, nullable=False
    )
    content_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, default=None)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_checked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    event: Mapped["Event | None"] = relationship()


class ScraperRun(Base):
    __tablename__ = "scraper_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    target_source_key: Mapped[str] = mapped_column(String(100), nullable=False)
    triggered_by: Mapped[str] = mapped_column(
        String(30), server_default="manual", default="manual", nullable=False
    )
    sources_total: Mapped[int] = mapped_column(Integer, server_default="0", default=0, nullable=False)
    sources_done: Mapped[int] = mapped_column(Integer, server_default="0", default=0, nullable=False)
    urls_discovered: Mapped[int] = mapped_column(
        Integer, server_default="0", default=0, nullable=False
    )
    events_created: Mapped[int] = mapped_column(
        Integer, server_default="0", default=0, nullable=False
    )
    events_updated: Mapped[int] = mapped_column(
        Integer, server_default="0", default=0, nullable=False
    )
    rejected_b2c: Mapped[int] = mapped_column(Integer, server_default="0", default=0, nullable=False)
    rejected_geo: Mapped[int] = mapped_column(Integer, server_default="0", default=0, nullable=False)
    rejected_past: Mapped[int] = mapped_column(
        Integer, server_default="0", default=0, nullable=False
    )
    errors_count: Mapped[int] = mapped_column(Integer, server_default="0", default=0, nullable=False)
    source_logs: Mapped[list[dict[str, object]]] = mapped_column(
        JSONB, server_default="[]", default=list, nullable=False
    )
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
