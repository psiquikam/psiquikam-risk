from datetime import date, datetime, timedelta, timezone

import pytest

from app.domain.validation import calculate_age, calculate_care_route, normalise_email, validate_observation, validate_profile


def test_email_is_trimmed_and_case_normalised():
    assert normalise_email("  PERSONA@EXAMPLE.COM  ") == "persona@example.com"


@pytest.mark.parametrize("value", [None, "", "not-an-email", "a@b", "a b@example.com"])
def test_invalid_email_is_rejected(value):
    with pytest.raises(ValueError):
        normalise_email(value)


def test_blood_pressure_observation_preserves_value_unit_and_utc_time():
    timestamp = "2026-11-20T10:30:00-05:00"
    code, value, unit, observed_at = validate_observation("systolic_blood_pressure", "132", "mmHg", timestamp)
    assert code == "systolic_blood_pressure"
    assert str(value) == "132"
    assert unit == "mmHg"
    assert observed_at == datetime(2026, 11, 20, 15, 30, tzinfo=timezone.utc)


def test_lipid_units_are_limited_to_declared_units():
    result = validate_observation("total_cholesterol", 5.3, "mmol/L", datetime.now(timezone.utc) - timedelta(minutes=2))
    assert result[2] == "mmol/L"
    with pytest.raises(ValueError):
        validate_observation("systolic_blood_pressure", 120, "mg/dL", datetime.now(timezone.utc))


def test_observation_rejects_unknown_code_negative_value_and_future_date():
    now = datetime.now(timezone.utc)
    with pytest.raises(ValueError):
        validate_observation("custom_field", 120, "mmHg", now)
    with pytest.raises(ValueError):
        validate_observation("systolic_blood_pressure", -1, "mmHg", now)
    with pytest.raises(ValueError):
        validate_observation("systolic_blood_pressure", 120, "mmHg", now + timedelta(days=1))


def test_observation_requires_timezone_aware_datetime():
    with pytest.raises(ValueError):
        validate_observation("systolic_blood_pressure", 120, "mmHg", datetime(2026, 11, 1, 12, 0))


def test_profile_rejects_minor_and_accepts_optional_fields():
    minor_dob = date.today().replace(year=date.today().year - 17).isoformat()
    with pytest.raises(ValueError):
        validate_profile({"date_of_birth": minor_dob})

    profile = validate_profile({"country_code": "CO", "smoking_status": "former", "has_diabetes_diagnosis": None})
    assert profile["country_code"] == "CO"
    assert profile["smoking_status"] == "former"


def test_care_route_blocks_first_event_route_when_history_is_declared():
    assert calculate_care_route([]) == "primary_prevention_tracking"
    assert calculate_care_route(["myocardial_infarction"]) == "cardiovascular_history_review"
    assert calculate_care_route(["transient_ischemic_attack"]) == "cardiovascular_history_review"
    # An unspecified item is still stored under cardiovascular antecedents;
    # it cannot be interpreted as proof that no prior event exists.
    assert calculate_care_route(["other"]) == "cardiovascular_history_review"


def test_validate_profile_records_hypertension_type():
    primary = validate_profile({
        "has_hypertension_diagnosis": True,
        "hypertension_type": "primary",
    })
    assert primary["hypertension_type"] == "primary"

    secondary = validate_profile({
        "has_hypertension_diagnosis": True,
        "hypertension_type": "secondary",
    })
    assert secondary["hypertension_type"] == "secondary"

    with pytest.raises(ValueError):
        validate_profile({
            "has_hypertension_diagnosis": False,
            "hypertension_type": "primary",
        })

    with pytest.raises(ValueError):
        validate_profile({
            "has_hypertension_diagnosis": True,
            "hypertension_type": "other",
        })


def test_calculate_age_uses_full_birthday_boundary():
    assert calculate_age(date(1986, 11, 28), date(2026, 11, 27)) == 39
    assert calculate_age(date(1986, 11, 27), date(2026, 11, 27)) == 40
