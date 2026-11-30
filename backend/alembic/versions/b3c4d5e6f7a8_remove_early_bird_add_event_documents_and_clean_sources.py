"""remove_early_bird_add_event_documents_and_clean_sources

Revision ID: b3c4d5e6f7a8
Revises: a2b3c4d5e6f7
Create Date: 2026-11-30 13:50:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b3c4d5e6f7a8"
down_revision: str | Sequence[str] | None = "a2b3c4d5e6f7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema: remove Early Bird from event_tariffs, create event_documents, clean legacy data/sources."""
    # 1. Remove Early Bird columns & indexes from event_tariffs
    op.drop_index("idx_tariffs_deadline", table_name="event_tariffs")
    op.drop_index("idx_tariffs_event_price", table_name="event_tariffs")
    op.drop_column("event_tariffs", "early_bird_deadline")
    op.drop_column("event_tariffs", "early_bird_price")
    op.create_index(
        "idx_tariffs_event_price",
        "event_tariffs",
        ["event_id", "base_price"],
        unique=False,
    )

    # 2. Create event_documents table and indexes
    op.create_table(
        "event_documents",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("event_id", sa.Integer(), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column(
            "content_type",
            sa.String(length=100),
            server_default="application/pdf",
            nullable=False,
        ),
        sa.Column("storage_path", sa.String(length=500), nullable=True),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("uploaded_by_user_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("file_deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "idx_event_documents_event_id",
        "event_documents",
        ["event_id"],
        unique=False,
    )
    op.create_index(
        "idx_event_documents_event_sha256",
        "event_documents",
        ["event_id", "sha256"],
        unique=False,
    )
    op.create_index(
        "idx_event_documents_active_files",
        "event_documents",
        ["event_id"],
        unique=False,
        postgresql_where=sa.text("storage_path IS NOT NULL AND file_deleted_at IS NULL"),
    )

    # 3. Clean stale RAG cache, Early Bird warnings, unpriced ready events, and off-topic scraper sources
    op.execute(sa.text("DELETE FROM llm_cache"))

    op.execute(
        sa.text(
            """
            UPDATE events
            SET missing_data_warnings = COALESCE(
                ARRAY(
                    SELECT w
                    FROM unnest(missing_data_warnings) AS w
                    WHERE lower(w) NOT LIKE '%early_bird%'
                      AND lower(w) NOT LIKE '%early bird%'
                ),
                ARRAY[]::varchar[]
            )
            WHERE missing_data_warnings IS NOT NULL
              AND array_length(missing_data_warnings, 1) > 0
            """
        )
    )

    op.execute(
        sa.text(
            """
            UPDATE events
            SET data_status = 'needs_enrichment',
                is_active = FALSE,
                missing_data_warnings = CASE
                    WHEN 'no_priced_tariffs' = ANY(missing_data_warnings)
                        THEN missing_data_warnings
                    ELSE array_append(missing_data_warnings, 'no_priced_tariffs'::varchar)
                END
            WHERE data_status = 'ready'
              AND NOT EXISTS (
                  SELECT 1
                  FROM event_tariffs t
                  WHERE t.event_id = events.id
                    AND t.base_price IS NOT NULL
              )
            """
        )
    )

    op.execute(
        sa.text(
            """
            DELETE FROM scraper_sources
            WHERE source_key IN ('expomap_design', 'design_mate', 'archdaily', 'archdialog')
              AND is_builtin = TRUE
            """
        )
    )

    op.execute(
        sa.text(
            """
            UPDATE scraper_sources
            SET b2b_filter_enabled = TRUE
            WHERE source_key IN ('architime', 'archi_ru', 'helpinver', 'votkuda')
              AND is_builtin = TRUE
            """
        )
    )


def downgrade() -> None:
    """Downgrade schema: drop event_documents and restore Early Bird columns/indexes on event_tariffs."""
    op.drop_index(
        "idx_event_documents_active_files",
        table_name="event_documents",
        postgresql_where=sa.text("storage_path IS NOT NULL AND file_deleted_at IS NULL"),
    )
    op.drop_index("idx_event_documents_event_sha256", table_name="event_documents")
    op.drop_index("idx_event_documents_event_id", table_name="event_documents")
    op.drop_table("event_documents")

    op.drop_index("idx_tariffs_event_price", table_name="event_tariffs")
    op.add_column(
        "event_tariffs",
        sa.Column("early_bird_price", sa.Numeric(precision=12, scale=2), nullable=True),
    )
    op.add_column(
        "event_tariffs",
        sa.Column("early_bird_deadline", sa.Date(), nullable=True),
    )
    op.create_index(
        "idx_tariffs_event_price",
        "event_tariffs",
        ["event_id", "base_price", "early_bird_price"],
        unique=False,
    )
    op.create_index(
        "idx_tariffs_deadline",
        "event_tariffs",
        ["early_bird_deadline"],
        unique=False,
        postgresql_where=sa.text("early_bird_deadline IS NOT NULL"),
    )
