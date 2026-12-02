from __future__ import annotations

import re
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
from decimal import Decimal, InvalidOperation


OBSERVATION_UNITS: dict[str, set[str]] = {
    "systolic_blood_pressure": {"mmHg"},
    "diastolic_blood_pressure": {"mmHg"},
    "body_weight": {"kg"},
    "body_height": {"cm"},
    "total_cholesterol": {"mg/dL", "mmol/L"},
    "ldl_cholesterol": {"mg/dL", "mmol/L"},
    "hdl_cholesterol": {"mg/dL", "mmol/L"},
    "triglycerides": {"mg/dL", "mmol/L"},
    "fasting_glucose": {"mg/dL", "mmol/L"},
    "hba1c": {"%", "mmol/mol"},
    "serum_creatinine": {"mg/dL", "umol/L"},
    "egfr": {"mL/min/1.73m2"},
    "urine_albumin_creatinine_ratio": {"mg/g", "mg/mmol"},
}

EVENT_TYPES = {
    "myocardial_infarction", "ischemic_stroke", "hemorrhagic_stroke",
    "transient_ischemic_attack", "peripheral_arterial_disease",
    "heart_failure", "cardiac_arrest", "other",
}
CONDITION_CODES = {
    "hypertension", "diabetes_type_1", "diabetes_type_2", "chronic_kidney_disease",
    "dyslipidemia", "obesity", "coronary_artery_disease", "peripheral_arterial_disease", "other",
}


def calculate_age(date_of_birth: date, today: date | None = None) -> int:
    """Calculate completed years using the Colombian local calendar by default."""
    reference_date = today or datetime.now(ZoneInfo("America/Bogota")).date()
    return reference_date.year - date_of_birth.year - (
        (reference_date.month, reference_date.day) < (date_of_birth.month, date_of_birth.day)
    )


def normalise_email(value: object) -> str:
    if not isinstance(value, str):
        raise ValueError("El correo electrónico es obligatorio")
    email = value.strip().lower()
    if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise ValueError("El correo electrónico no tiene un formato válido")
    return email


def validate_observation(code: object, value: object, unit: object, observed_at: object) -> tuple[str, Decimal, str, datetime]:
    if not isinstance(code, str) or code not in OBSERVATION_UNITS:
        raise ValueError("El tipo de observación no está permitido")
    if not isinstance(unit, str) or unit not in OBSERVATION_UNITS[code]:
        raise ValueError("La unidad no corresponde al tipo de observación")
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("El valor debe ser numérico") from None
    if not number.is_finite() or number < 0 or number > Decimal("1000000"):
        raise ValueError("El valor está fuera del rango técnico admitido")
    if isinstance(observed_at, str):
        try:
            observed = datetime.fromisoformat(observed_at.replace("Z", "+00:00"))
        except ValueError:
            raise ValueError("La fecha debe estar en formato ISO 8601") from None
    elif isinstance(observed_at, datetime):
        observed = observed_at
    else:
        raise ValueError("La fecha de observación es obligatoria")
    if observed.tzinfo is None:
        raise ValueError("La fecha debe incluir zona horaria")
    observed = observed.astimezone(timezone.utc)
    if observed > datetime.now(timezone.utc):
        raise ValueError("La fecha de observación no puede estar en el futuro")
    return code, number, unit, observed


def calculate_care_route(events: list[str]) -> str:
    # Cualquier registro en el módulo de antecedentes cardiovasculares, incluido
    # "other", debe impedir que el expediente se presente como libre de eventos.
    # La ruta es informativa: no verifica ni confirma clínicamente el antecedente.
    return "cardiovascular_history_review" if bool(events) else "primary_prevention_tracking"


def validate_profile(payload: dict) -> dict:
    allowed = {"date_of_birth", "sex_for_reference_model", "country_code", "smoking_status",
               "has_hypertension_diagnosis", "hypertension_type", "has_diabetes_diagnosis", "has_chronic_kidney_disease"}
    unknown = set(payload) - allowed
    if unknown:
        raise ValueError("El perfil contiene campos no permitidos")
    result = dict(payload)
    if "date_of_birth" in result and result["date_of_birth"]:
        try:
            dob = date.fromisoformat(result["date_of_birth"])
        except (TypeError, ValueError):
            raise ValueError("La fecha de nacimiento debe tener formato AAAA-MM-DD") from None
        today = datetime.now(ZoneInfo("America/Bogota")).date()
        age = calculate_age(dob, today)
        if dob > today or dob < date(1900, 1, 1) or age < 18:
            raise ValueError("La fecha de nacimiento está fuera del rango permitido para una cuenta de personas adultas")
        result["date_of_birth"] = dob
    if result.get("sex_for_reference_model") not in (None, "", "female", "male", "not_specified"):
        raise ValueError("El valor de sexo para referencia no es válido")
    if result.get("sex_for_reference_model") == "":
        result["sex_for_reference_model"] = None
    country = result.get("country_code", "CO")
    if not isinstance(country, str) or not re.fullmatch(r"[A-Z]{2}", country):
        raise ValueError("El código de país debe tener dos letras mayúsculas")
    result["country_code"] = country
    if result.get("smoking_status", "unknown") not in ("never", "former", "current", "unknown"):
        raise ValueError("La categoría de tabaquismo no es válida")
    result.setdefault("smoking_status", "unknown")
    for field in ("has_hypertension_diagnosis", "has_diabetes_diagnosis", "has_chronic_kidney_disease"):
        if field in result and result[field] not in (None, True, False):
            raise ValueError(f"{field} debe ser verdadero, falso o no informado")
    hypertension_type = result.get("hypertension_type", "unknown")
    if not isinstance(hypertension_type, str) or hypertension_type not in {"primary", "secondary", "unknown"}:
        raise ValueError("El tipo de hipertensión debe ser primary, secondary o unknown")
    if result.get("has_hypertension_diagnosis") is not True and hypertension_type != "unknown":
        raise ValueError("El tipo de hipertensión solo se registra cuando existe diagnóstico declarado")
    result["hypertension_type"] = hypertension_type
    return result
