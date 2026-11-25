"""Initial schema for individual accounts and longitudinal health record.

Revision ID: 0001_initial
Revises:
Create Date: 2026-11-24
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("password_hash", sa.String(512), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("adult_attested_at", sa.DateTime(timezone=True)),
        sa.Column("email_verified_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.CheckConstraint("status IN ('pending_verification','active','disabled')", name="ck_users_status"),
    )

    op.create_table(
        "auth_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("refresh_token_hash", sa.String(64), nullable=False),
        sa.Column("csrf_token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("refresh_token_hash", name="uq_auth_sessions_refresh_hash"),
    )
    op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"])

    op.create_table(
        "email_action_tokens",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("purpose", sa.String(30), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_email_action_tokens_hash"),
        sa.CheckConstraint("purpose IN ('verify_email','password_reset')", name="ck_email_action_purpose"),
    )
    op.create_index("ix_email_action_tokens_user_id", "email_action_tokens", ["user_id"])

    op.create_table(
        "consent_events",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("scope", sa.String(16), nullable=False),
        sa.Column("action", sa.String(12), nullable=False),
        sa.Column("notice_version", sa.String(64), nullable=False),
        sa.Column("purposes", sa.JSON(), nullable=False),
        sa.Column("explicit", sa.Boolean(), nullable=False),
        sa.Column("notice_sha256", sa.String(64), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("scope IN ('account','health')", name="ck_consent_scope"),
        sa.CheckConstraint("action IN ('granted','withdrawn')", name="ck_consent_action"),
        sa.CheckConstraint("explicit = true", name="ck_consent_explicit"),
    )
    op.create_index("ix_consent_events_user_id", "consent_events", ["user_id"])

    op.create_table(
        "user_profiles",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, nullable=False),
        sa.Column("date_of_birth", sa.Date()),
        sa.Column("sex_for_reference_model", sa.String(16)),
        sa.Column("country_code", sa.String(2), nullable=False),
        sa.Column("smoking_status", sa.String(16), nullable=False),
        sa.Column("has_hypertension_diagnosis", sa.Boolean()),
        sa.Column("has_diabetes_diagnosis", sa.Boolean()),
        sa.Column("has_chronic_kidney_disease", sa.Boolean()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("sex_for_reference_model IS NULL OR sex_for_reference_model IN ('female','male','not_specified')", name="ck_profile_sex_reference"),
        sa.CheckConstraint("smoking_status IN ('never','former','current','unknown')", name="ck_profile_smoking"),
        sa.CheckConstraint("length(country_code) = 2 AND country_code = upper(country_code)", name="ck_profile_country_code"),
    )

    op.create_table(
        "health_conditions",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column("display_name", sa.String(160), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("source", sa.String(24), nullable=False),
        sa.Column("onset_date", sa.Date()),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("status IN ('active','resolved','unknown')", name="ck_condition_status"),
        sa.CheckConstraint("source IN ('self_reported','clinician_reported')", name="ck_condition_source"),
    )
    op.create_index("ix_health_conditions_user_id", "health_conditions", ["user_id"])

    op.create_table(
        "cardiovascular_events",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(40), nullable=False),
        sa.Column("event_date", sa.Date()),
        sa.Column("source", sa.String(24), nullable=False),
        sa.Column("details", sa.String(500)),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("event_type IN ('myocardial_infarction','ischemic_stroke','hemorrhagic_stroke','transient_ischemic_attack','peripheral_arterial_disease','heart_failure','cardiac_arrest','other')", name="ck_cv_event_type"),
        sa.CheckConstraint("source IN ('self_reported','clinician_reported')", name="ck_cv_event_source"),
    )
    op.create_index("ix_cardiovascular_events_user_id", "cardiovascular_events", ["user_id"])

    op.create_table(
        "observations",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(48), nullable=False),
        sa.Column("value", sa.Numeric(14, 4), nullable=False),
        sa.Column("unit", sa.String(24), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("context", sa.JSON()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("value >= 0", name="ck_observation_nonnegative"),
        sa.CheckConstraint("source IN ('manual','laboratory_report_transcribed','device_recorded')", name="ck_observation_source"),
    )
    op.create_index("ix_observations_user_id", "observations", ["user_id"])
    op.create_index("ix_observations_user_code_time", "observations", ["user_id", "code", "observed_at"])

    op.create_table(
        "audit_events",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE")),
        sa.Column("action", sa.String(80), nullable=False),
        sa.Column("resource_type", sa.String(48), nullable=False),
        sa.Column("resource_id", sa.String(64)),
        sa.Column("outcome", sa.String(16), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("safe_details", sa.JSON()),
        sa.CheckConstraint("outcome IN ('success','failure','denied')", name="ck_audit_outcome"),
    )
    op.create_index("ix_audit_events_user_id", "audit_events", ["user_id"])

    # Row-Level Security on every user-owned health table. The application sets app.user_id
    # with SET LOCAL for each authenticated request; a missing context yields no visible rows.
    protected_tables = (
        "consent_events", "user_profiles", "health_conditions",
        "cardiovascular_events", "observations", "audit_events",
    )
    for table_name in protected_tables:
        op.execute(sa.text(f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY"))
        op.execute(sa.text(f"ALTER TABLE {table_name} FORCE ROW LEVEL SECURITY"))
        op.execute(sa.text(
            f"CREATE POLICY {table_name}_user_isolation ON {table_name} "
            "USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid) "
            "WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)"
        ))


def downgrade() -> None:
    for table_name in ("audit_events", "observations", "cardiovascular_events", "health_conditions", "user_profiles", "consent_events", "email_action_tokens", "auth_sessions", "users"):
        op.drop_table(table_name)
