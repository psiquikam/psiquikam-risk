"""Add user-scoped SCORE2-PURE risk calculation history.

Revision ID: 0002_risk_calculations
Revises: 0001_initial
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_risk_calculations"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "risk_calculations",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("model_code", sa.String(64), nullable=False),
        sa.Column("model_version", sa.String(32), nullable=False),
        sa.Column("risk_percent", sa.Numeric(8, 4), nullable=False),
        sa.Column("input_snapshot", sa.JSON(), nullable=False),
        sa.Column("computed_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("risk_percent >= 0 AND risk_percent <= 100", name="ck_risk_calculations_percent"),
    )
    op.create_index("ix_risk_calculations_user_id", "risk_calculations", ["user_id"])
    op.create_index("ix_risk_calculations_user_time", "risk_calculations", ["user_id", "computed_at"])
    op.execute("ALTER TABLE risk_calculations ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE risk_calculations FORCE ROW LEVEL SECURITY")
    op.execute(sa.text(
        "CREATE POLICY risk_calculations_user_isolation ON risk_calculations "
        "USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid) "
        "WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)"
    ))


def downgrade() -> None:
    op.drop_index("ix_risk_calculations_user_time", table_name="risk_calculations")
    op.drop_index("ix_risk_calculations_user_id", table_name="risk_calculations")
    op.drop_table("risk_calculations")
