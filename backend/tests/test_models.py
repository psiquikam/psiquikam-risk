from datetime import datetime, timezone
import uuid

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Base, ConsentEvent, Observation, User, UserProfile


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite+pysqlite:///:memory:", future=True)
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def test_initial_schema_can_store_user_profile_observation_and_consent(db_session):
    user = User(email="demo@example.test", password_hash="argon2-placeholder", status="active")
    db_session.add(user)
    db_session.flush()
    profile = UserProfile(user_id=user.id, country_code="CO", smoking_status="unknown")
    consent = ConsentEvent(
        user_id=user.id,
        scope="health",
        action="granted",
        notice_version="DEV-SYNTHETIC-0.1",
        purposes=["personal_health_record"],
        explicit=True,
        notice_sha256="a" * 64,
    )
    observation = Observation(
        user_id=user.id,
        code="systolic_blood_pressure",
        value=128,
        unit="mmHg",
        observed_at=datetime.now(timezone.utc),
        source="manual",
    )
    db_session.add_all([profile, consent, observation])
    db_session.commit()
    assert db_session.scalar(select(User).where(User.email == "demo@example.test")) is not None
    assert db_session.scalar(select(Observation).where(Observation.user_id == user.id)).unit == "mmHg"
    assert db_session.scalar(select(ConsentEvent).where(ConsentEvent.user_id == user.id)).scope == "health"


def test_unique_email_constraint_is_enforced(db_session):
    db_session.add(User(email="same@example.test", password_hash="one", status="pending_verification"))
    db_session.commit()
    db_session.add(User(email="same@example.test", password_hash="two", status="pending_verification"))
    with pytest.raises(IntegrityError):
        db_session.commit()


def test_user_profile_foreign_key_and_check_constraints_are_present():
    assert "user_profiles" in Base.metadata.tables
    assert "observations" in Base.metadata.tables
    assert "consent_events" in Base.metadata.tables
    assert any(constraint.name == "ck_observation_nonnegative" for constraint in Base.metadata.tables["observations"].constraints)
