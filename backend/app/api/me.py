from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import uuid
from zoneinfo import ZoneInfo

from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import delete, select

from ..domain.validation import CONDITION_CODES, EVENT_TYPES, calculate_age, calculate_care_route, validate_observation, validate_profile
from ..domain.score2_pure import MODEL_CODE, MODEL_VERSION, Score2InputError, calculate_score2_pure
from ..models import AuditEvent, AuthSession, CardiovascularEvent, ConsentEvent, EmailActionToken, HealthCondition, Observation, RiskCalculation, User, UserProfile
from ..notices import health_data_notice
from ..services import record_audit
from .common import api_error, get_json_object, require_auth


me_bp = Blueprint("me", __name__)
ALLOWED_PURPOSES = {"personal_health_record"}


def _health_consent_active() -> bool:
    latest = g.db.scalar(select(ConsentEvent).where(ConsentEvent.user_id == g.current_user.id, ConsentEvent.scope == "health").order_by(ConsentEvent.recorded_at.desc(), ConsentEvent.id.desc()).limit(1))
    return bool(latest and latest.action == "granted" and latest.explicit)


def _date_value(value):
    if value in (None, ""):
        return None
    try:
        return date.fromisoformat(value)
    except (ValueError, TypeError):
        raise ValueError("La fecha debe tener formato AAAA-MM-DD") from None


def _score2_eligibility(profile: UserProfile | None, user_id: uuid.UUID):
    if profile is None:
        return None, api_error(422, "score2_profile_required", "Complete el perfil cardiovascular antes de calcular el riesgo")
    if profile.country_code != "CO":
        return None, api_error(422, "score2_country_not_supported", "Esta implementación corresponde a la recalibración SCORE2-PURE para Colombia")
    if profile.date_of_birth is None:
        return None, api_error(422, "score2_birth_date_required", "Registre la fecha de nacimiento")
    age = calculate_age(profile.date_of_birth)
    if not 40 <= age <= 69:
        return None, api_error(422, "score2_age_outside_range", "SCORE2-PURE está delimitado a personas de 40 a 69 años")
    if profile.sex_for_reference_model not in {"female", "male"}:
        return None, api_error(422, "score2_sex_required", "Seleccione sexo femenino o masculino para la referencia del modelo")
    # Cualquier tipo de hipertensión declarada (primaria, secundaria o en estudio)
    # permite calcular: la estimación usa los factores registrados y la interfaz
    # añade las advertencias correspondientes al tipo declarado.
    if profile.has_hypertension_diagnosis is not True:
        return None, api_error(422, "score2_hypertension_required", "Se requiere diagnóstico declarado de hipertensión arterial (primaria, secundaria o en estudio) para usar este modelo")
    if profile.has_diabetes_diagnosis is not False:
        return None, api_error(422, "score2_diabetes_not_supported", "SCORE2 no debe aplicarse a personas con diabetes; confirme que no existe este diagnóstico")
    if profile.smoking_status not in {"never", "former", "current"}:
        return None, api_error(422, "score2_smoking_status_required", "Registre el estado de tabaquismo")

    # The form stores every item in the cardiovascular-events module as a
    # declared cardiovascular antecedent. "other" is intentionally included:
    # an unspecified event must not be silently treated as absence of CVD.
    prior_event = g.db.scalar(
        select(CardiovascularEvent.id)
        .where(CardiovascularEvent.user_id == user_id)
        .limit(1)
    )

    declared_conditions = set(g.db.scalars(
        select(HealthCondition.code).where(HealthCondition.user_id == user_id)
    ).all())

    # La diabetes declarada como condición sigue excluida: SCORE2 no es el
    # modelo de riesgo para personas con diabetes.
    if declared_conditions & {"diabetes_type_1", "diabetes_type_2"}:
        return None, api_error(422, "score2_diabetes_not_supported", "SCORE2 no debe aplicarse a personas con diabetes; confirme que no existe este diagnóstico")

    # Antecedentes cardiovasculares (incluido «other») y enfermedad coronaria o
    # arterial periférica declarada activan el contexto de prevención secundaria:
    # el cálculo se permite, se guarda con ese contexto y la interfaz explica que
    # las guías clasifican la ECV establecida como riesgo muy alto por definición
    # (ESC 2021).
    established_cvd = prior_event is not None or bool(
        declared_conditions & {"coronary_artery_disease", "peripheral_artery_disease"}
    )
    ckd_condition = "chronic_kidney_disease" in declared_conditions
    ckd_declared = (
        True if profile.has_chronic_kidney_disease is True or ckd_condition
        else profile.has_chronic_kidney_disease
    )
    return {
        "age": age,
        "profile": profile,
        "chronic_kidney_disease_declared": ckd_declared,
        "prevention_context": "secondary" if established_cvd else "primary",
    }, None


def _risk_calculation_json(row: RiskCalculation):
    snapshot = row.input_snapshot or {}
    return {
        "id": str(row.id),
        "model_code": row.model_code,
        "model_version": row.model_version,
        "risk_percent": float(row.risk_percent),
        "horizon_years": 10,
        "computed_at": row.computed_at.isoformat(),
        "inputs": snapshot,
    }


def _profile_json(profile: UserProfile, event_types: list[str]):
    return {
        "date_of_birth": profile.date_of_birth.isoformat() if profile.date_of_birth else None,
        "sex_for_reference_model": profile.sex_for_reference_model,
        "country_code": profile.country_code,
        "smoking_status": profile.smoking_status,
        "has_hypertension_diagnosis": profile.has_hypertension_diagnosis,
        "hypertension_type": profile.hypertension_type,
        "has_diabetes_diagnosis": profile.has_diabetes_diagnosis,
        "has_chronic_kidney_disease": profile.has_chronic_kidney_disease,
        "care_route": calculate_care_route(event_types),
        "route_note": "Ruta informativa derivada de antecedentes declarados; no constituye diagnóstico ni clasificación clínica.",
    }


@me_bp.get("")
@require_auth
def current_account():
    return jsonify(user={"id": str(g.current_user.id), "email": g.current_user.email, "status": g.current_user.status})


@me_bp.get("/consents")
@require_auth
def list_consents():
    rows = g.db.scalars(select(ConsentEvent).where(ConsentEvent.user_id == g.current_user.id).order_by(ConsentEvent.recorded_at.desc()).limit(20)).all()
    version, notice_text, notice_hash = health_data_notice()
    settings = current_app.config["PSIQUIKAM_SETTINGS"]
    return jsonify(items=[{
        "id": str(row.id), "scope": row.scope, "action": row.action, "notice_version": row.notice_version,
        "purposes": row.purposes, "explicit": row.explicit, "recorded_at": row.recorded_at.isoformat(),
    } for row in rows], active=_health_consent_active(), notice={"version": version, "text": notice_text, "sha256": notice_hash, "approved_for_production": settings.privacy_notice_approved})


@me_bp.post("/consents")
@require_auth
def record_consent():
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    action = payload.get("action")
    purposes = payload.get("purposes")
    if not isinstance(action, str):
        return api_error(400, "invalid_consent_action", "La acción debe ser granted o withdrawn")
    explicit = payload.get("explicit") is True
    if action not in {"granted", "withdrawn"}:
        return api_error(400, "invalid_consent_action", "La acción debe ser granted o withdrawn")
    if action == "granted":
        if not explicit or purposes != ["personal_health_record"]:
            return api_error(400, "explicit_consent_required", "Se requiere aceptación explícita de la finalidad del expediente personal")
        settings = current_app.config["PSIQUIKAM_SETTINGS"]
        if settings.app_env == "production" and not settings.privacy_notice_approved:
            return api_error(503, "privacy_notice_not_approved", "El aviso de privacidad no está aprobado para producción")
        if settings.app_env != "production" and not settings.allow_synthetic_health_data:
            return api_error(503, "health_data_processing_disabled", "El registro de datos de salud está deshabilitado")
    else:
        purposes = ["personal_health_record"]
        explicit = True

    version, _notice_text, notice_hash = health_data_notice()
    event = ConsentEvent(
        user_id=g.current_user.id,
        scope="health",
        action=action,
        notice_version=version,
        purposes=purposes,
        explicit=explicit,
        notice_sha256=notice_hash,
    )
    g.db.add(event)
    g.db.flush()
    record_audit(g.db, g.current_user.id, f"consent.{action}", "consent_event", str(event.id), safe_details={"notice_version": version})
    return jsonify(id=str(event.id), action=event.action, notice_version=event.notice_version, active=(action == "granted"), recorded_at=event.recorded_at.isoformat()), 201


@me_bp.get("/profile")
@require_auth
def get_profile():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para acceder al perfil de salud")
    profile = g.db.get(UserProfile, g.current_user.id)
    if profile is None:
        return jsonify(profile=None, exists=False), 200
    events = g.db.scalars(select(CardiovascularEvent.event_type).where(CardiovascularEvent.user_id == g.current_user.id)).all()
    return jsonify(profile=_profile_json(profile, events), exists=True), 200


@me_bp.put("/profile")
@require_auth
def put_profile():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para registrar el perfil de salud")
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    try:
        values = validate_profile(payload)
    except ValueError as exc:
        return api_error(400, "invalid_profile", str(exc))
    profile = g.db.get(UserProfile, g.current_user.id)
    if profile is None:
        profile = UserProfile(user_id=g.current_user.id)
        g.db.add(profile)
    for key, value in values.items():
        setattr(profile, key, value)
    g.db.flush()
    record_audit(g.db, g.current_user.id, "profile.updated", "user_profile", str(g.current_user.id))
    events = g.db.scalars(select(CardiovascularEvent.event_type).where(CardiovascularEvent.user_id == g.current_user.id)).all()
    return jsonify(profile=_profile_json(profile, events)), 200


@me_bp.get("/events")
@require_auth
def list_events():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para consultar antecedentes")
    rows = g.db.scalars(select(CardiovascularEvent).where(CardiovascularEvent.user_id == g.current_user.id).order_by(CardiovascularEvent.event_date.desc().nullslast())).all()
    return jsonify(items=[{
        "id": str(row.id), "event_type": row.event_type,
        "event_date": row.event_date.isoformat() if row.event_date else None,
        "source": row.source, "details": row.details,
    } for row in rows], care_route=calculate_care_route([row.event_type for row in rows])), 200


@me_bp.post("/events")
@require_auth
def create_event():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para registrar antecedentes")
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    event_type = payload.get("event_type")
    if not isinstance(event_type, str) or event_type not in EVENT_TYPES:
        return api_error(400, "invalid_event_type", "El tipo de antecedente no está permitido")
    source = payload.get("source", "self_reported")
    if not isinstance(source, str) or source not in {"self_reported", "clinician_reported"}:
        return api_error(400, "invalid_source", "El origen del antecedente no está permitido")
    try:
        event_date = _date_value(payload.get("event_date"))
    except ValueError as exc:
        return api_error(400, "invalid_event_date", str(exc))
    details = payload.get("details")
    if details is not None and (not isinstance(details, str) or len(details) > 500):
        return api_error(400, "invalid_event_details", "El detalle debe contener máximo 500 caracteres")
    event = CardiovascularEvent(user_id=g.current_user.id, event_type=event_type, event_date=event_date, source=source, details=details)
    g.db.add(event)
    g.db.flush()
    record_audit(g.db, g.current_user.id, "cardiovascular_event.created", "cardiovascular_event", str(event.id))
    return jsonify(id=str(event.id), event_type=event.event_type, care_route=calculate_care_route([event_type])), 201


@me_bp.get("/conditions")
@require_auth
def list_conditions():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para consultar condiciones")
    rows = g.db.scalars(select(HealthCondition).where(HealthCondition.user_id == g.current_user.id).order_by(HealthCondition.recorded_at.desc())).all()
    return jsonify(items=[{
        "id": str(row.id), "code": row.code, "display_name": row.display_name,
        "status": row.status, "source": row.source,
        "onset_date": row.onset_date.isoformat() if row.onset_date else None,
    } for row in rows]), 200


@me_bp.post("/conditions")
@require_auth
def create_condition():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para registrar condiciones")
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    code = payload.get("code")
    if not isinstance(code, str) or code not in CONDITION_CODES:
        return api_error(400, "invalid_condition_code", "El código de condición no está permitido")
    display_name = payload.get("display_name")
    if not isinstance(display_name, str) or not display_name.strip() or len(display_name.strip()) > 160:
        return api_error(400, "invalid_display_name", "El nombre de la condición es obligatorio y admite máximo 160 caracteres")
    status = payload.get("status", "active")
    source = payload.get("source", "self_reported")
    if (
        not isinstance(status, str)
        or status not in {"active", "resolved", "unknown"}
        or not isinstance(source, str)
        or source not in {"self_reported", "clinician_reported"}
    ):
        return api_error(400, "invalid_condition", "El estado o el origen no son válidos")
    try:
        onset_date = _date_value(payload.get("onset_date"))
    except ValueError as exc:
        return api_error(400, "invalid_onset_date", str(exc))
    row = HealthCondition(user_id=g.current_user.id, code=code, display_name=display_name.strip(), status=status, source=source, onset_date=onset_date)
    g.db.add(row)
    g.db.flush()
    record_audit(g.db, g.current_user.id, "health_condition.created", "health_condition", str(row.id))
    return jsonify(id=str(row.id), code=row.code, status=row.status), 201


@me_bp.patch("/conditions/<uuid:condition_id>")
@require_auth
def update_condition_status(condition_id: uuid.UUID):
    """Update the declared status of a condition owned by the authenticated user."""
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para modificar condiciones")
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    if set(payload) != {"status"}:
        return api_error(400, "invalid_condition_update", "Solo se admite actualizar el estado de la condición")
    status = payload.get("status")
    if not isinstance(status, str) or status not in {"active", "resolved", "unknown"}:
        return api_error(400, "invalid_condition_status", "El estado debe ser active, resolved o unknown")
    row = g.db.scalar(
        select(HealthCondition)
        .where(
            HealthCondition.id == condition_id,
            HealthCondition.user_id == g.current_user.id,
        )
        .with_for_update()
    )
    if row is None:
        return api_error(404, "condition_not_found", "No se encontró la condición declarada")
    previous_status = row.status
    row.status = status
    g.db.flush()
    record_audit(
        g.db,
        g.current_user.id,
        "health_condition.status_updated",
        "health_condition",
        str(row.id),
        safe_details={"previous_status": previous_status, "new_status": status},
    )
    return jsonify(
        id=str(row.id), code=row.code, display_name=row.display_name,
        status=row.status, source=row.source,
        onset_date=row.onset_date.isoformat() if row.onset_date else None,
    ), 200


@me_bp.post("/demo-data/seed")
@require_auth
def seed_synthetic_demo_data():
    """Create a one-time, clearly marked synthetic cardiovascular workspace.

    This route is intentionally unavailable outside development/test environments
    and only works when synthetic-data processing is explicitly enabled.
    Existing user data is never overwritten or merged.
    """
    settings = current_app.config["PSIQUIKAM_SETTINGS"]
    if settings.app_env not in {"development", "test"} or not settings.allow_synthetic_health_data:
        return api_error(404, "demo_feature_unavailable", "La carga de demostración no está disponible")

    # The seed operation has no client-controlled parameters. Require a valid,
    # empty JSON object so malformed/array bodies cannot trigger a side effect.
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    if payload:
        return api_error(
            400,
            "invalid_demo_seed_payload",
            "La carga sintética no admite parámetros; envíe un objeto JSON vacío",
        )

    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para cargar datos sintéticos")

    # Serialize concurrent requests for the same account before checking emptiness.
    g.db.execute(select(User.id).where(User.id == g.current_user.id).with_for_update()).scalar_one_or_none()

    existing_profile = g.db.get(UserProfile, g.current_user.id)
    existing_observation = g.db.scalar(
        select(Observation.id).where(Observation.user_id == g.current_user.id).limit(1)
    )
    existing_event = g.db.scalar(
        select(CardiovascularEvent.id).where(CardiovascularEvent.user_id == g.current_user.id).limit(1)
    )
    existing_condition = g.db.scalar(
        select(HealthCondition.id).where(HealthCondition.user_id == g.current_user.id).limit(1)
    )
    existing_calculation = g.db.scalar(
        select(RiskCalculation.id).where(RiskCalculation.user_id == g.current_user.id).limit(1)
    )
    if any((existing_profile, existing_observation, existing_event, existing_condition, existing_calculation)):
        return api_error(
            409,
            "demo_seed_requires_empty_workspace",
            "La carga sintética solo está disponible para un expediente vacío; no se modificaron datos existentes",
        )

    now = datetime.now(timezone.utc)
    today = datetime.now(ZoneInfo("America/Bogota")).date()
    try:
        birth_date = today.replace(year=today.year - 55)
    except ValueError:  # February 29 in a leap year.
        birth_date = today.replace(year=today.year - 55, day=28)

    profile = UserProfile(
        user_id=g.current_user.id,
        date_of_birth=birth_date,
        sex_for_reference_model="female",
        country_code="CO",
        smoking_status="current",
        has_hypertension_diagnosis=True,
        hypertension_type="primary",
        has_diabetes_diagnosis=False,
        has_chronic_kidney_disease=False,
    )
    g.db.add(profile)

    # Three time points per calculation variable make the trend chart useful
    # while keeping the latest values inside the model's technical input bounds.
    synthetic_series = (
        ("systolic_blood_pressure", ((60, "136.0000"), (30, "132.0000"), (7, "128.0000")), "mmHg"),
        ("total_cholesterol", ((60, "218.0000"), (30, "210.0000"), (7, "202.0000")), "mg/dL"),
        ("hdl_cholesterol", ((60, "44.0000"), (30, "46.0000"), (7, "49.0000")), "mg/dL"),
    )
    created_observations = []
    for code, readings, unit in synthetic_series:
        for days_ago, value in readings:
            row = Observation(
                user_id=g.current_user.id,
                code=code,
                value=Decimal(value),
                unit=unit,
                observed_at=now - timedelta(days=days_ago),
                source="manual",
                context={"synthetic_demo": True, "demo_pack": "CV-ELIGIBLE-01"},
            )
            g.db.add(row)
            created_observations.append(row)

    condition = HealthCondition(
        user_id=g.current_user.id,
        code="hypertension",
        display_name="Hipertensión arterial primaria (dato sintético)",
        status="active",
        source="self_reported",
        onset_date=None,
    )
    g.db.add(condition)
    g.db.flush()
    record_audit(
        g.db,
        g.current_user.id,
        "demo.synthetic_workspace_seeded",
        "demo_workspace",
        "CV-ELIGIBLE-01",
        safe_details={"observation_count": len(created_observations), "condition_count": 1, "profile_age_years": 55},
    )
    return jsonify(
        message="Se creó un expediente enteramente sintético. Revise los datos antes de generar una estimación.",
        demo_pack="CV-ELIGIBLE-01",
        profile_created=True,
        observations_created=len(created_observations),
        conditions_created=1,
        cardiovascular_events_created=0,
    ), 201


@me_bp.get("/observations")
@require_auth
def list_observations():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para consultar observaciones")
    try:
        limit = int(request.args.get("limit", "100"))
    except ValueError:
        return api_error(400, "invalid_limit", "El límite debe ser un número entero")
    if limit < 1 or limit > 200:
        return api_error(400, "invalid_limit", "El límite debe estar entre 1 y 200")
    query = select(Observation).where(Observation.user_id == g.current_user.id, Observation.archived_at.is_(None)).order_by(Observation.observed_at.desc()).limit(limit)
    rows = g.db.scalars(query).all()
    return jsonify(items=[{
        "id": str(row.id), "code": row.code, "value": str(row.value), "unit": row.unit,
        "observed_at": row.observed_at.isoformat(), "source": row.source,
        "synthetic_demo": bool((row.context or {}).get("synthetic_demo", False)),
    } for row in rows]), 200


@me_bp.post("/observations")
@require_auth
def create_observation():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para registrar observaciones")
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    try:
        code, value, unit, observed_at = validate_observation(payload.get("code"), payload.get("value"), payload.get("unit"), payload.get("observed_at"))
    except ValueError as exc:
        return api_error(400, "invalid_observation", str(exc))
    source = payload.get("source", "manual")
    if not isinstance(source, str) or source not in {"manual", "laboratory_report_transcribed", "device_recorded"}:
        return api_error(400, "invalid_source", "El origen de la observación no está permitido")
    row = Observation(user_id=g.current_user.id, code=code, value=value, unit=unit, observed_at=observed_at, source=source)
    g.db.add(row)
    g.db.flush()
    record_audit(g.db, g.current_user.id, "observation.created", "observation", str(row.id))
    return jsonify(id=str(row.id), code=row.code, value=str(row.value), unit=row.unit, observed_at=row.observed_at.isoformat()), 201


@me_bp.delete("/observations/<uuid:observation_id>")
@require_auth
def archive_observation(observation_id: uuid.UUID):
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para modificar observaciones")
    row = g.db.scalar(select(Observation).where(Observation.id == observation_id, Observation.user_id == g.current_user.id, Observation.archived_at.is_(None)))
    if row is None:
        return api_error(404, "observation_not_found", "No se encontró la observación")
    row.archived_at = datetime.now(timezone.utc)
    record_audit(g.db, g.current_user.id, "observation.archived", "observation", str(row.id))
    return jsonify(message="Observación archivada"), 200


@me_bp.post("/risk-calculations")
@require_auth
def create_score2_pure_calculation():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para calcular y conservar el riesgo cardiovascular")
    payload, body_error = get_json_object()
    if body_error is not None:
        return body_error
    required_fields = {
        "systolic_bp_mmhg", "total_cholesterol", "total_cholesterol_unit",
        "hdl_cholesterol", "hdl_cholesterol_unit", "current_statin_use",
    }
    allowed_fields = required_fields | {"measurement_observation_ids"}
    if not required_fields.issubset(payload) or not set(payload).issubset(allowed_fields):
        return api_error(400, "invalid_score2_payload", "Se requieren presión sistólica, colesterol total y HDL con sus unidades; solo se admite además la referencia opcional a observaciones propias")

    if not isinstance(payload.get("current_statin_use"), bool):
        return api_error(400, "invalid_score2_statin_status", "Indique si actualmente utiliza estatinas")

    observation_ids = payload.get("measurement_observation_ids", {})
    measurement_fields = {
        "systolic_bp_mmhg": ("systolic_blood_pressure", {"mmHg"}, "systolic_bp_mmhg", None),
        "total_cholesterol": ("total_cholesterol", {"mg/dL", "mmol/L"}, "total_cholesterol", "total_cholesterol_unit"),
        "hdl_cholesterol": ("hdl_cholesterol", {"mg/dL", "mmol/L"}, "hdl_cholesterol", "hdl_cholesterol_unit"),
    }
    if not isinstance(observation_ids, dict) or not set(observation_ids).issubset(measurement_fields):
        return api_error(400, "invalid_score2_observation_sources", "Las referencias de medición no tienen una estructura válida")

    # Resolve selected observations on the server. Never trust a client-supplied
    # value or unit when the request claims that it came from a stored record.
    calculation_values = dict(payload)
    measurement_sources: dict[str, dict[str, object]] = {}
    for field, (expected_code, accepted_units, value_key, unit_key) in measurement_fields.items():
        observation_id = observation_ids.get(field)
        if observation_id is None:
            measurement_sources[field] = {
                "source_type": "manual",
                "recorded_value": str(payload[value_key]),
                "recorded_unit": payload[unit_key] if unit_key else "mmHg",
            }
            continue
        if not isinstance(observation_id, str):
            return api_error(400, "invalid_score2_observation_source", "Una observación seleccionada no está disponible para este expediente")
        try:
            parsed_observation_id = uuid.UUID(observation_id)
        except (ValueError, TypeError, AttributeError):
            return api_error(400, "invalid_score2_observation_source", "Una observación seleccionada no está disponible para este expediente")
        observation = g.db.scalar(
            select(Observation).where(
                Observation.id == parsed_observation_id,
                Observation.user_id == g.current_user.id,
                Observation.code == expected_code,
                Observation.archived_at.is_(None),
            )
        )
        if observation is None or observation.unit not in accepted_units:
            return api_error(400, "invalid_score2_observation_source", "Una observación seleccionada no está disponible para este expediente o no utiliza una unidad admitida")
        calculation_values[value_key] = float(observation.value)
        if unit_key:
            calculation_values[unit_key] = observation.unit
        measurement_sources[field] = {
            "source_type": "observation",
            "observation_id": str(observation.id),
            "observed_at": observation.observed_at.isoformat(),
            "recorded_source": observation.source,
            "recorded_value": str(observation.value),
            "recorded_unit": observation.unit,
            "synthetic_demo": bool((observation.context or {}).get("synthetic_demo", False)),
        }

    profile = g.db.get(UserProfile, g.current_user.id)
    eligibility, eligibility_error = _score2_eligibility(profile, g.current_user.id)
    if eligibility_error is not None:
        return eligibility_error

    try:
        result = calculate_score2_pure(
            age=eligibility["age"],
            sex=profile.sex_for_reference_model,
            current_smoker=profile.smoking_status == "current",
            systolic_bp_mmhg=calculation_values["systolic_bp_mmhg"],
            total_cholesterol=calculation_values["total_cholesterol"],
            total_cholesterol_unit=calculation_values["total_cholesterol_unit"],
            hdl_cholesterol=calculation_values["hdl_cholesterol"],
            hdl_cholesterol_unit=calculation_values["hdl_cholesterol_unit"],
        )
    except Score2InputError as exc:
        return api_error(400, "invalid_score2_input", str(exc))

    computed_at = datetime.now(timezone.utc)
    snapshot = {
        "age_years": result.age,
        "sex_for_reference_model": result.sex,
        "smoking_status": profile.smoking_status,
        "systolic_bp_mmhg": float(result.systolic_bp_mmhg),
        "total_cholesterol_mmol_l": float(result.total_cholesterol_mmol_l),
        "hdl_cholesterol_mmol_l": float(result.hdl_cholesterol_mmol_l),
        "uncalibrated_score2_percent": round(result.uncalibrated_probability * 100.0, 4),
        "high_risk_region_score2_percent": round(result.high_risk_region_probability * 100.0, 4),
        "colombia_correction_factor": result.correction_factor,
        "hypertension_declared": True,
        "hypertension_type": profile.hypertension_type,
        "prevention_context": eligibility["prevention_context"],
        "diabetes_declared": False,
        "chronic_kidney_disease_declared": eligibility["chronic_kidney_disease_declared"],
        "current_statin_use": payload["current_statin_use"],
        "country_code": "CO",
        "measurement_sources": measurement_sources,
    }
    row = RiskCalculation(
        user_id=g.current_user.id,
        model_code=MODEL_CODE,
        model_version=MODEL_VERSION,
        risk_percent=Decimal(str(result.risk_percent)).quantize(Decimal("0.0001")),
        input_snapshot=snapshot,
        computed_at=computed_at,
    )
    g.db.add(row)
    g.db.flush()
    record_audit(g.db, g.current_user.id, "risk.score2_pure.calculated", "risk_calculation", str(row.id), safe_details={"model_code": MODEL_CODE, "model_version": MODEL_VERSION})
    return jsonify(calculation=_risk_calculation_json(row)), 201


@me_bp.get("/risk-calculations")
@require_auth
def list_risk_calculations():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para consultar el historial de riesgo cardiovascular")
    rows = g.db.scalars(
        select(RiskCalculation)
        .where(RiskCalculation.user_id == g.current_user.id)
        .order_by(RiskCalculation.computed_at.desc())
        .limit(50)
    ).all()
    return jsonify(items=[_risk_calculation_json(row) for row in rows]), 200


@me_bp.delete("/account")
@require_auth
def delete_account():
    """Derecho de supresión: elimina del servidor la cuenta y todo el expediente.

    Replica la garantía del modo local: perfil, observaciones, condiciones,
    antecedentes, cálculos, consentimientos, tokens de acción, sesiones,
    auditoría y la propia cuenta. La operación es irreversible y no deja copia
    asociada al usuario en ninguna tabla de la base de datos.
    """
    user_id = g.current_user.id
    for model in (
        UserProfile,
        Observation,
        HealthCondition,
        CardiovascularEvent,
        RiskCalculation,
        ConsentEvent,
        AuditEvent,
        EmailActionToken,
        AuthSession,
    ):
        g.db.execute(delete(model).where(model.user_id == user_id))
    g.db.delete(g.current_user)
    g.db.commit()
    return jsonify(message="La cuenta y todos los datos asociados fueron eliminados del servidor."), 200
