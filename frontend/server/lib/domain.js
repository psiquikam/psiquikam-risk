/**
 * Dominio de validación del modo servidor.
 *
 * Puerto fiel de las reglas del modo local (frontend/src/local/localApi.ts),
 * que a su vez replica backend/app/domain/validation.py: mismas listas de
 * códigos y unidades, mismos mensajes de error exactos. El cálculo SCORE2
 * vive en ./score2.js (puerto generado desde src/local/score2.ts, validado
 * con 8154 comprobaciones contra los casos dorados).
 */

export class DomainError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// ─── Listas canónicas (idénticas al backend y al modo local) ────────────

export const OBSERVATION_UNITS = {
  systolic_blood_pressure: ['mmHg'],
  diastolic_blood_pressure: ['mmHg'],
  body_weight: ['kg'],
  body_height: ['cm'],
  total_cholesterol: ['mg/dL', 'mmol/L'],
  ldl_cholesterol: ['mg/dL', 'mmol/L'],
  hdl_cholesterol: ['mg/dL', 'mmol/L'],
  triglycerides: ['mg/dL', 'mmol/L'],
  fasting_glucose: ['mg/dL', 'mmol/L'],
  hba1c: ['%', 'mmol/mol'],
  serum_creatinine: ['mg/dL', 'umol/L'],
  egfr: ['mL/min/1.73m2'],
  urine_albumin_creatinine_ratio: ['mg/g', 'mg/mmol'],
};

export const EVENT_TYPES = new Set([
  'myocardial_infarction', 'ischemic_stroke', 'hemorrhagic_stroke',
  'transient_ischemic_attack', 'peripheral_arterial_disease',
  'heart_failure', 'cardiac_arrest', 'other',
]);

export const CONDITION_CODES = new Set([
  'hypertension', 'diabetes_type_1', 'diabetes_type_2', 'chronic_kidney_disease',
  'dyslipidemia', 'obesity', 'coronary_artery_disease', 'peripheral_arterial_disease', 'other',
]);

export const OBSERVATION_SOURCES = new Set(['manual', 'laboratory_report_transcribed', 'device_recorded']);
export const EVENT_SOURCES = new Set(['self_reported', 'clinician_reported']);
export const CONDITION_SOURCES = new Set(['self_reported', 'clinician_reported']);

// ─── Utilidades ─────────────────────────────────────────────────────────

export function nowISO() {
  return new Date().toISOString();
}

export function normaliseEmail(value) {
  if (typeof value !== 'string') throw new DomainError('El correo electrónico es obligatorio', 'invalid_email');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError('El correo electrónico no tiene un formato válido', 'invalid_email');
  }
  return email;
}

export function isoDateValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new DomainError('La fecha debe tener formato AAAA-MM-DD', 'invalid_date');
  }
  return value;
}

export function calculateAge(dateOfBirth, today = new Date()) {
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  let age = today.getFullYear() - dob.getFullYear();
  const beforeBirthday = today.getMonth() < dob.getMonth()
    || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** Ruta informativa derivada de antecedentes declarados (no clínica). */
export function calculateCareRoute(eventTypes) {
  return eventTypes.length > 0 ? 'cardiovascular_history_review' : 'primary_prevention_tracking';
}

export const CARE_ROUTE_NOTE = 'Ruta informativa derivada de antecedentes declarados; no constituye diagnóstico ni clasificación clínica.';

// ─── Validación de perfil ───────────────────────────────────────────────

export function validateProfile(payload) {
  if (payload === null || typeof payload !== 'object') {
    throw new DomainError('El perfil contiene campos no permitidos', 'invalid_profile');
  }
  const allowed = new Set(['date_of_birth', 'sex_for_reference_model', 'country_code', 'smoking_status',
    'has_hypertension_diagnosis', 'hypertension_type', 'has_diabetes_diagnosis', 'has_chronic_kidney_disease', 'care_route', 'route_note']);
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) throw new DomainError('El perfil contiene campos no permitidos', 'invalid_profile');
  }
  const result = { ...payload };

  if (result.date_of_birth) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result.date_of_birth)) {
      throw new DomainError('La fecha de nacimiento debe tener formato AAAA-MM-DD', 'invalid_profile');
    }
    const today = new Date();
    if (result.date_of_birth > today.toISOString().slice(0, 10) || result.date_of_birth < '1900-01-01' || calculateAge(result.date_of_birth, today) < 18) {
      throw new DomainError('La fecha de nacimiento está fuera del rango permitido para una cuenta de personas adultas', 'invalid_profile');
    }
  } else {
    result.date_of_birth = null;
  }

  let sex = result.sex_for_reference_model ?? null;
  if (sex === '') sex = null;
  if (![null, 'female', 'male', 'not_specified'].includes(sex)) {
    throw new DomainError('El valor de sexo para referencia no es válido', 'invalid_profile');
  }
  result.sex_for_reference_model = sex;

  const country = result.country_code ?? 'CO';
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new DomainError('El código de país debe tener dos letras mayúsculas', 'invalid_profile');
  }
  result.country_code = country;

  const smoking = result.smoking_status ?? 'unknown';
  if (!['never', 'former', 'current', 'unknown'].includes(smoking)) {
    throw new DomainError('La categoría de tabaquismo no es válida', 'invalid_profile');
  }
  result.smoking_status = smoking;

  for (const field of ['has_hypertension_diagnosis', 'has_diabetes_diagnosis', 'has_chronic_kidney_disease']) {
    const value = result[field];
    if (value !== undefined && value !== null && typeof value !== 'boolean') {
      throw new DomainError(`${field} debe ser verdadero, falso o no informado`, 'invalid_profile');
    }
    result[field] = value ?? null;
  }

  const hypertensionType = result.hypertension_type ?? 'unknown';
  if (!['primary', 'secondary', 'unknown'].includes(hypertensionType)) {
    throw new DomainError('El tipo de hipertensión debe ser primary, secondary o unknown', 'invalid_profile');
  }
  if (result.has_hypertension_diagnosis !== true && hypertensionType !== 'unknown') {
    throw new DomainError('El tipo de hipertensión solo se registra cuando existe diagnóstico declarado', 'invalid_profile');
  }
  result.hypertension_type = hypertensionType;
  return result;
}

// ─── Validación de observaciones ────────────────────────────────────────

export function validateObservation(payload) {
  const code = payload?.code;
  if (typeof code !== 'string' || !(code in OBSERVATION_UNITS)) {
    throw new DomainError('El tipo de observación no está permitido', 'invalid_observation');
  }
  const unit = payload.unit;
  if (typeof unit !== 'string' || !OBSERVATION_UNITS[code].includes(unit)) {
    throw new DomainError('La unidad no corresponde al tipo de observación', 'invalid_observation');
  }
  const number = Number(payload.value);
  if (!Number.isFinite(number) || number < 0 || number > 1000000) {
    throw new DomainError('El valor está fuera del rango técnico admitido', 'invalid_observation');
  }
  const observedAt = String(payload.observed_at ?? '');
  const observed = new Date(observedAt);
  if (Number.isNaN(observed.getTime()) || !/[Zz]|[+-]\d{2}:\d{2}$/.test(observedAt)) {
    throw new DomainError('La fecha debe estar en formato ISO 8601 con zona horaria', 'invalid_observation');
  }
  if (observed.getTime() > Date.now()) {
    throw new DomainError('La fecha de observación no puede estar en el futuro', 'invalid_observation');
  }
  const source = payload.source ?? 'manual';
  if (typeof source !== 'string' || !OBSERVATION_SOURCES.has(source)) {
    throw new DomainError('El origen de la observación no está permitido', 'invalid_observation');
  }
  return { code, value: String(number), unit, observed_at: observed.toISOString(), source };
}
