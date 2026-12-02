"""Record hypertension type for SCORE2-PURE population eligibility.

Revision ID: 0003_profile_hypertension_type
Revises: 0002_risk_calculations
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_profile_hypertension_type"
down_revision = "0002_risk_calculations"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_profiles",
        sa.Column("hypertension_type", sa.String(16), nullable=False, server_default="unknown"),
    )
    op.create_check_constraint(
        "ck_profile_hypertension_type",
        "user_profiles",
        "hypertension_type IN ('primary','secondary','unknown')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_profile_hypertension_type", "user_profiles", type_="check")
    op.drop_column("user_profiles", "hypertension_type")
