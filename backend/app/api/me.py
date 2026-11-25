from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
import uuid

from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import select

from ..domain.validation import CONDITION_CODES, EVENT_TYPES, calculate_care_route, validate_observation, validate_profile
from ..models import CardiovascularEvent, ConsentEvent, HealthCondition, Observation, UserProfile
from ..notices import health_data_notice
from ..services import record_audit
from .common import api_error, require_auth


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


def _profile_json(profile: UserProfile, event_types: list[str]):
    return {
        "date_of_birth": profile.date_of_birth.isoformat() if profile.date_of_birth else None,
        "sex_for_reference_model": profile.sex_for_reference_model,
        "country_code": profile.country_code,
        "smoking_status": profile.smoking_status,
        "has_hypertension_diagnosis": profile.has_hypertension_diagnosis,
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
    payload = request.get_json(silent=True) or {}
    action = payload.get("action")
    purposes = payload.get("purposes")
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
    payload = request.get_json(silent=True) or {}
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
    payload = request.get_json(silent=True) or {}
    event_type = payload.get("event_type")
    if event_type not in EVENT_TYPES:
        return api_error(400, "invalid_event_type", "El tipo de antecedente no está permitido")
    source = payload.get("source", "self_reported")
    if source not in {"self_reported", "clinician_reported"}:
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
    payload = request.get_json(silent=True) or {}
    code = payload.get("code")
    if code not in CONDITION_CODES:
        return api_error(400, "invalid_condition_code", "El código de condición no está permitido")
    display_name = payload.get("display_name")
    if not isinstance(display_name, str) or not display_name.strip() or len(display_name.strip()) > 160:
        return api_error(400, "invalid_display_name", "El nombre de la condición es obligatorio y admite máximo 160 caracteres")
    status = payload.get("status", "active")
    source = payload.get("source", "self_reported")
    if status not in {"active", "resolved", "unknown"} or source not in {"self_reported", "clinician_reported"}:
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
    } for row in rows]), 200


@me_bp.post("/observations")
@require_auth
def create_observation():
    if not _health_consent_active():
        return api_error(403, "health_data_consent_required", "Se requiere consentimiento explícito para registrar observaciones")
    payload = request.get_json(silent=True) or {}
    try:
        code, value, unit, observed_at = validate_observation(payload.get("code"), payload.get("value"), payload.get("unit"), payload.get("observed_at"))
    except ValueError as exc:
        return api_error(400, "invalid_observation", str(exc))
    source = payload.get("source", "manual")
    if source not in {"manual", "laboratory_report_transcribed", "device_recorded"}:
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
