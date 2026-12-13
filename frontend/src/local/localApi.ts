/**
 * Implementación local completa de la API de Psiquikam Risk.
 *
 * Toda la aplicación funciona SIN servidor: las cuentas, el expediente y los
 * cálculos se procesan y persisten en este navegador (IndexedDB + Web Crypto).
 * La superficie exportada replica exactamente la interfaz del cliente HTTP
 * original (api/riskApi/refreshSession/getAccessToken), de modo que la
 * interfaz de React no cambia; solo desaparece la dependencia de red.
 *
 * Garantías de diseño (equivalentes a las del backend Flask):
 * - Aislamiento por cuenta: toda lectura/escritura filtra por user_id.
 * - El expediente requiere consentimiento explícito activo.
 * - Nunca se confía en un valor enviado por el cliente cuando la medición
 *   declara provenir de una observación almacenada: el valor se resuelve
 *   desde el registro del expediente.
 * - Auditoría de acciones sin copiar valores clínicos.
 */
import {
  STORES, deleteAllByUser, deleteRecord, getAllByUser, getAllRecords, getRecord, putRecord,
} from './db';
import type {
  ActionTokenRecord, AuditEventRecord, CardiovascularEventRecord, ConditionRecord,
  ConsentEventRecord, ObservationRecord, ProfileRecord, RiskCalculationRecord,
  SessionRecord, UserRecord,
} from './db';
import { hashPassword, randomToken, verifyPassword } from './crypto';
import type { PasswordHash } from './crypto';
import { getAccountPrivacyNotice, getHealthDataNotice } from './notices';
import { SCORE2_MODEL_CODE, SCORE2_MODEL_VERSION, calculateScore2Pure } from './score2';

// ─── Tipos públicos (idénticos a los del cliente HTTP original) ──────────

export type ApiError = { error?: { code?: string; message?: string } };

export type ProfilePayload = {
  date_of_birth?: string | null;
  sex_for_reference_model?: 'female' | 'male' | 'not_specified' | null;
  country_code?: string;
  smoking_status?: 'never' | 'former' | 'current' | 'unknown';
  has_hypertension_diagnosis?: boolean | null;
  hypertension_type?: 'primary' | 'secondary' | 'unknown';
  has_diabetes_diagnosis?: boolean | null;
  has_chronic_kidney_disease?: boolean | null;
  care_route?: string;
  route_note?: string;
};

export type Observation = { id: string; code: string; value: string; unit: string; observed_at: string; source: string; synthetic_demo?: boolean };
export type ObservationInput = { code: string; value: number; unit: string; observed_at: string; source: string };
export type HealthConditionStatus = 'active' | 'resolved' | 'unknown';
export type HealthCondition = { id: string; code: string; display_name: string; status: HealthConditionStatus; source: 'self_reported' | 'clinician_reported'; onset_date: string | null };
export type HealthConditionInput = { code: string; display_name: string; status: HealthConditionStatus; source: 'self_reported'; onset_date?: string | null };

export type Score2MeasurementField = 'systolic_bp_mmhg' | 'total_cholesterol' | 'hdl_cholesterol';
export type MeasurementSourceSnapshot = {
  source_type: 'manual' | 'observation';
  observation_id?: string;
  observed_at?: string;
  recorded_source?: string;
  recorded_value: string;
  recorded_unit: string;
  synthetic_demo?: boolean;
};

export type Score2PureInput = {
  systolic_bp_mmhg: number;
  total_cholesterol: number;
  total_cholesterol_unit: 'mg/dL' | 'mmol/L';
  hdl_cholesterol: number;
  hdl_cholesterol_unit: 'mg/dL' | 'mmol/L';
  current_statin_use: boolean;
  measurement_observation_ids?: Partial<Record<Score2MeasurementField, string>>;
};

export type RiskCalculation = {
  id: string;
  model_code: string;
  model_version: string;
  risk_percent: number;
  horizon_years: number;
  computed_at: string;
  inputs: {
    age_years: number;
    sex_for_reference_model: 'female' | 'male';
    smoking_status: string;
    systolic_bp_mmhg: number;
    total_cholesterol_mmol_l: number;
    hdl_cholesterol_mmol_l: number;
    uncalibrated_score2_percent: number;
    high_risk_region_score2_percent: number;
    colombia_correction_factor: number;
    current_statin_use: boolean;
    hypertension_declared: boolean;
    hypertension_type: 'primary' | 'secondary' | 'unknown';
    /** 'secondary' cuando el expediente registra antecedente cardiovascular o
     *  enfermedad coronaria/periférica declarada; ausente en registros previos. */
    prevention_context?: 'primary' | 'secondary';
    diabetes_declared: boolean;
    chronic_kidney_disease_declared: boolean | null;
    country_code: string;
    measurement_sources?: Partial<Record<Score2MeasurementField, MeasurementSourceSnapshot>>;
  };
};

// ─── Dominio compartido (mismas listas que backend/app/domain/validation.py) ─

const OBSERVATION_UNITS: Record<string, string[]> = {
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

const EVENT_TYPES = new Set([
  'myocardial_infarction', 'ischemic_stroke', 'hemorrhagic_stroke',
  'transient_ischemic_attack', 'peripheral_arterial_disease',
  'heart_failure', 'cardiac_arrest', 'other',
]);

const CONDITION_CODES = new Set([
  'hypertension', 'diabetes_type_1', 'diabetes_type_2', 'chronic_kidney_disease',
  'dyslipidemia', 'obesity', 'coronary_artery_disease', 'peripheral_arterial_disease', 'other',
]);

const OBSERVATION_SOURCES = new Set(['manual', 'laboratory_report_transcribed', 'device_recorded']);
const EVENT_SOURCES = new Set(['self_reported', 'clinician_reported']);
const CONDITION_SOURCES = new Set(['self_reported', 'clinician_reported']);
const SESSION_DAYS = 14;
const RESET_TOKEN_MINUTES = 60;

// ─── Utilidades ─────────────────────────────────────────────────────────

class LocalApiError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

function nowISO(): string {
  return new Date().toISOString();
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return randomToken(16);
}

function normaliseEmail(value: unknown): string {
  if (typeof value !== 'string') throw new LocalApiError('El correo electrónico es obligatorio');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new LocalApiError('El correo electrónico no tiene un formato válido');
  }
  return email;
}

function isoDateValue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new LocalApiError('La fecha debe tener formato AAAA-MM-DD');
  }
  return value;
}

function calculateAge(dateOfBirth: string, today = new Date()): number {
  const dob = new Date(`${dateOfBirth}T00:00:00`);
  let age = today.getFullYear() - dob.getFullYear();
  const beforeBirthday = today.getMonth() < dob.getMonth()
    || (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function calculateCareRoute(eventTypes: string[]): string {
  // Cualquier antecedente registrado, incluido «other», impide presentar el
  // expediente como libre de eventos. La ruta es informativa, no clínica.
  return eventTypes.length > 0 ? 'cardiovascular_history_review' : 'primary_prevention_tracking';
}

async function recordAudit(userId: string, action: string, entityType: string, entityId: string, details: Record<string, unknown> | null = null): Promise<void> {
  const event: AuditEventRecord = {
    id: uuid(), user_id: userId, action, entity_type: entityType, entity_id: entityId,
    at: nowISO(), details,
  };
  await putRecord(STORES.auditEvents, event);
}

// ─── Sesión y autenticación ──────────────────────────────────────

const SESSION_STORAGE_KEY = 'psiquikam.local-session';

let accessToken: string | null = null;

type StoredSession = { token: string; csrf_token: string };

function readStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    return parsed && typeof parsed.token === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSession | null): void {
  try {
    if (session) window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch { /* Sin almacenamiento persistente la sesión solo vive en memoria. */ }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

async function findSession(): Promise<SessionRecord | null> {
  const stored = readStoredSession();
  const token = accessToken ?? stored?.token ?? null;
  if (!token) return null;
  const session = await getRecord<SessionRecord>(STORES.sessions, token);
  if (!session || session.expires_at <= nowISO()) return null;
  return session;
}

async function requireSession(): Promise<SessionRecord> {
  const session = await findSession();
  if (!session) throw new LocalApiError('La sesión no está disponible o expiró; inicie sesión de nuevo', 'refresh_session_invalid');
  return session;
}

async function requireUser(): Promise<UserRecord> {
  const session = await requireSession();
  const user = await getRecord<UserRecord>(STORES.users, session.user_id);
  if (!user || user.status !== 'active') {
    throw new LocalApiError('La sesión no está disponible o expiró; inicie sesión de nuevo', 'refresh_session_invalid');
  }
  return user;
}

async function createSession(userId: string): Promise<void> {
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const session: SessionRecord = {
    token: randomToken(32),
    user_id: userId,
    csrf_token: randomToken(24),
    created_at: now.toISOString(),
    last_seen_at: now.toISOString(),
    expires_at: expires.toISOString(),
  };
  await putRecord(STORES.sessions, session);
  accessToken = session.token;
  writeStoredSession({ token: session.token, csrf_token: session.csrf_token });
}

export async function refreshSession(): Promise<boolean> {
  const session = await findSession();
  if (!session) {
    accessToken = null;
    writeStoredSession(null);
    return false;
  }
  // Sesión renovable con ventana deslizante, como la cookie del backend.
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await putRecord<SessionRecord>(STORES.sessions, { ...session, last_seen_at: now.toISOString(), expires_at: expires.toISOString() });
  accessToken = session.token;
  return true;
}

async function destroySession(): Promise<void> {
  const stored = readStoredSession();
  const token = accessToken ?? stored?.token ?? null;
  if (token) await deleteRecord(STORES.sessions, token);
  accessToken = null;
  writeStoredSession(null);
}

// ─── Consentimientos de datos de salud ─────────────────────────────

async function healthConsentActive(userId: string): Promise<boolean> {
  const events = await getAllByUser<ConsentEventRecord>(STORES.consentEvents, userId);
  events.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at) || b.id.localeCompare(a.id));
  const latest = events[0];
  return Boolean(latest && latest.action === 'granted' && latest.explicit);
}

async function requireHealthConsent(userId: string): Promise<void> {
  if (!(await healthConsentActive(userId))) {
    throw new LocalApiError('Se requiere consentimiento explícito para acceder al expediente de salud', 'health_data_consent_required');
  }
}

// ─── API de cuenta y expediente ─────────────────────────────────────────

export const api = {
  async privacyNotice() {
    return getAccountPrivacyNotice();
  },

  async register(email: string, password: string, adult_attested: boolean, account_notice_accepted: boolean): Promise<{ message: string }> {
    if (account_notice_accepted !== true) {
      throw new LocalApiError('Debe aceptar el aviso de tratamiento de datos para crear una cuenta', 'account_notice_required');
    }
    if (adult_attested !== true) {
      throw new LocalApiError('El registro está limitado a personas adultas', 'adult_attestation_required');
    }
    const normalised = normaliseEmail(email);
    const hash: PasswordHash = await hashPassword(password); // Valida 12-256 caracteres.
    const users = await getAllRecordsByPredicate<UserRecord>(STORES.users, (user) => user.email === normalised);
    if (users.length > 0) {
      throw new LocalApiError('Ya existe una cuenta con ese correo electrónico en este navegador. Inicie sesión o restablezca la contraseña.', 'email_already_registered');
    }
    const notice = await getAccountPrivacyNotice();
    const user: UserRecord = {
      id: uuid(),
      email: normalised,
      password: hash,
      status: 'active',
      created_at: nowISO(),
      adult_attested_at: nowISO(),
      account_notice: { version: notice.version, sha256: notice.sha256, accepted_at: nowISO() },
      email_verified_at: nowISO(), // En modo local no hay verificación por correo: la cuenta nace activa.
    };
    await putRecord(STORES.users, user);
    await recordAudit(user.id, 'account.registered', 'user', user.id, { notice_version: notice.version });
    return { message: 'Cuenta creada en este navegador. Ya puede iniciar sesión; no se requiere verificación por correo en el modo local.' };
  },

  async resendVerification(email: string): Promise<{ message: string }> {
    normaliseEmail(email);
    return { message: 'En el modo local las cuentas se activan al crearlas; no se requiere verificación por correo electrónico.' };
  },

  async verifyEmail(token: string): Promise<{ message: string }> {
    if (!token) throw new LocalApiError('El enlace de verificación no contiene un token válido.', 'invalid_action_token');
    return { message: 'En el modo local la cuenta ya se encuentra activa; no se requiere verificación por correo electrónico.' };
  },

  async login(email: string, password: string): Promise<void> {
    const normalised = normaliseEmail(email);
    const users = await getAllRecordsByPredicate<UserRecord>(STORES.users, (user) => user.email === normalised);
    const user = users[0] ?? null;
    const valid = await verifyPassword(user?.password ?? null, password);
    if (!user || !valid || user.status !== 'active') {
      throw new LocalApiError('Correo o contraseña no válidos', 'invalid_credentials');
    }
    await createSession(user.id);
    await recordAudit(user.id, 'account.login', 'user', user.id);
  },

  async logout(): Promise<void> {
    await destroySession();
  },

  async me() {
    const user = await requireUser();
    return { user: { id: user.id, email: user.email, status: user.status } };
  },

  async consents() {
    const user = await requireUser();
    const events = await getAllByUser<ConsentEventRecord>(STORES.consentEvents, user.id);
    events.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    const notice = await getHealthDataNotice();
    return {
      active: await healthConsentActive(user.id),
      notice,
      items: events.slice(0, 20).map((event) => ({
        action: event.action, notice_version: event.notice_version, recorded_at: event.recorded_at,
      })),
    };
  },

  async grantConsent(): Promise<void> {
    const user = await requireUser();
    const notice = await getHealthDataNotice();
    const event: ConsentEventRecord = {
      id: uuid(), user_id: user.id, scope: 'health', action: 'granted',
      notice_version: notice.version, notice_sha256: notice.sha256,
      purposes: ['personal_health_record'], explicit: true, recorded_at: nowISO(),
    };
    await putRecord(STORES.consentEvents, event);
    await recordAudit(user.id, 'consent.granted', 'consent_event', event.id, { notice_version: notice.version });
  },

  async withdrawConsent(): Promise<void> {
    const user = await requireUser();
    const notice = await getHealthDataNotice();
    const event: ConsentEventRecord = {
      id: uuid(), user_id: user.id, scope: 'health', action: 'withdrawn',
      notice_version: notice.version, notice_sha256: notice.sha256,
      purposes: ['personal_health_record'], explicit: true, recorded_at: nowISO(),
    };
    await putRecord(STORES.consentEvents, event);
    await recordAudit(user.id, 'consent.withdrawn', 'consent_event', event.id, { notice_version: notice.version });
  },

  async profile() {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const profile = await getRecord<ProfileRecord>(STORES.profiles, user.id);
    if (!profile) return { profile: null, exists: false };
    const events = await getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id);
    return { profile: profileJson(profile, events), exists: true };
  },

  async saveProfile(payload: ProfilePayload): Promise<{ profile: ProfilePayload }> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const values = validateProfile(payload);
    const profile: ProfileRecord = {
      user_id: user.id, ...values, updated_at: nowISO(),
    } as ProfileRecord;
    await putRecord(STORES.profiles, profile);
    await recordAudit(user.id, 'profile.updated', 'user_profile', user.id);
    const events = await getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id);
    return { profile: profileJson(profile, events) };
  },

  async observations() {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const rows = await getAllByUser<ObservationRecord>(STORES.observations, user.id);
    const visible = rows.filter((row) => row.archived_at === null)
      .sort((a, b) => b.observed_at.localeCompare(a.observed_at))
      .slice(0, 100);
    return {
      items: visible.map((row) => ({
        id: row.id, code: row.code, value: row.value, unit: row.unit,
        observed_at: row.observed_at, source: row.source, synthetic_demo: row.synthetic_demo,
      })),
    };
  },

  async addObservation(payload: ObservationInput): Promise<void> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const values = validateObservation(payload);
    const record: ObservationRecord = {
      id: uuid(), user_id: user.id, ...values, archived_at: null, synthetic_demo: false,
    };
    await putRecord(STORES.observations, record);
    await recordAudit(user.id, 'observation.created', 'observation', record.id);
  },

  async archiveObservation(id: string): Promise<void> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const record = await getRecord<ObservationRecord>(STORES.observations, id);
    if (!record || record.user_id !== user.id || record.archived_at !== null) {
      throw new LocalApiError('No se encontró la observación', 'observation_not_found');
    }
    await putRecord(STORES.observations, { ...record, archived_at: nowISO() });
    await recordAudit(user.id, 'observation.archived', 'observation', record.id);
  },

  async events() {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const rows = await getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id);
    rows.sort((a, b) => (b.event_date ?? '').localeCompare(a.event_date ?? ''));
    return {
      items: rows.map((row) => ({
        id: row.id, event_type: row.event_type, event_date: row.event_date,
        source: row.source, details: row.details,
      })),
      care_route: calculateCareRoute(rows.map((row) => row.event_type)),
    };
  },

  async addEvent(payload: { event_type: string; event_date?: string; source?: string }): Promise<void> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const eventType = payload.event_type;
    if (typeof eventType !== 'string' || !EVENT_TYPES.has(eventType)) {
      throw new LocalApiError('El tipo de antecedente no está permitido', 'invalid_event_type');
    }
    const source = payload.source ?? 'self_reported';
    if (typeof source !== 'string' || !EVENT_SOURCES.has(source)) {
      throw new LocalApiError('El origen del antecedente no está permitido', 'invalid_source');
    }
    const record: CardiovascularEventRecord = {
      id: uuid(), user_id: user.id, event_type: eventType,
      event_date: isoDateValue(payload.event_date), source, details: null, created_at: nowISO(),
    };
    await putRecord(STORES.cardiovascularEvents, record);
    await recordAudit(user.id, 'cardiovascular_event.created', 'cardiovascular_event', record.id);
  },

  async conditions() {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const rows = await getAllByUser<ConditionRecord>(STORES.conditions, user.id);
    rows.sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    return {
      items: rows.map((row) => ({
        id: row.id, code: row.code, display_name: row.display_name,
        status: row.status, source: row.source, onset_date: row.onset_date,
      })),
    };
  },

  async addCondition(payload: HealthConditionInput): Promise<void> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const code = payload.code;
    if (typeof code !== 'string' || !CONDITION_CODES.has(code)) {
      throw new LocalApiError('El código de condición no está permitido', 'invalid_condition_code');
    }
    const displayName = payload.display_name?.trim();
    if (typeof displayName !== 'string' || displayName.length === 0 || displayName.length > 160) {
      throw new LocalApiError('El nombre de la condición es obligatorio y admite máximo 160 caracteres', 'invalid_display_name');
    }
    const status = payload.status ?? 'active';
    const source = payload.source ?? 'self_reported';
    if (
      (typeof status !== 'string' || !['active', 'resolved', 'unknown'].includes(status))
      || (typeof source !== 'string' || !CONDITION_SOURCES.has(source))
    ) {
      throw new LocalApiError('El estado o el origen no son válidos', 'invalid_condition');
    }
    const record: ConditionRecord = {
      id: uuid(), user_id: user.id, code, display_name: displayName,
      status, source: 'self_reported', onset_date: isoDateValue(payload.onset_date), recorded_at: nowISO(),
    };
    await putRecord(STORES.conditions, record);
    await recordAudit(user.id, 'health_condition.created', 'health_condition', record.id);
  },

  async updateConditionStatus(id: string, status: HealthConditionStatus): Promise<void> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    if (typeof status !== 'string' || !['active', 'resolved', 'unknown'].includes(status)) {
      throw new LocalApiError('El estado debe ser active, resolved o unknown', 'invalid_condition_status');
    }
    const record = await getRecord<ConditionRecord>(STORES.conditions, id);
    if (!record || record.user_id !== user.id) {
      throw new LocalApiError('No se encontró la condición declarada', 'condition_not_found');
    }
    const previous = record.status;
    await putRecord(STORES.conditions, { ...record, status });
    await recordAudit(user.id, 'health_condition.status_updated', 'health_condition', record.id, { previous_status: previous, new_status: status });
  },

  async seedDemoWorkspace(): Promise<{ message: string; demo_pack: string; profile_created: boolean; observations_created: number; conditions_created: number; cardiovascular_events_created: number }> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    // Solo sobre un expediente vacío; nunca se combinan ni sobrescriben datos.
    const existing = await Promise.all([
      getRecord<ProfileRecord>(STORES.profiles, user.id),
      getAllByUser<ObservationRecord>(STORES.observations, user.id),
      getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id),
      getAllByUser<ConditionRecord>(STORES.conditions, user.id),
      getAllByUser<RiskCalculationRecord>(STORES.riskCalculations, user.id),
    ]);
    if (existing.some((result) => Array.isArray(result) ? result.length > 0 : result != null)) {
      throw new LocalApiError('La carga sintética solo está disponible para un expediente vacío; no se modificaron datos existentes', 'demo_seed_requires_empty_workspace');
    }

    const today = new Date();
    let birthYear = today.getFullYear() - 55;
    if (today.getMonth() === 1 && today.getDate() === 29) birthYear = today.getFullYear() - 55; // 29 de febrero: se acepta el año común.
    const birthDate = `${birthYear}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const profile: ProfileRecord = {
      user_id: user.id, date_of_birth: birthDate, sex_for_reference_model: 'female',
      country_code: 'CO', smoking_status: 'current', has_hypertension_diagnosis: true,
      hypertension_type: 'primary', has_diabetes_diagnosis: false, has_chronic_kidney_disease: false,
      updated_at: nowISO(),
    };
    await putRecord(STORES.profiles, profile);

    // Tres puntos por variable: la gráfica de tendencia es útil y los últimos
    // valores quedan dentro de los límites técnicos del modelo.
    const syntheticSeries: Array<[string, Array<[number, string]>, string]> = [
      ['systolic_blood_pressure', [[60, '136'], [30, '132'], [7, '128']], 'mmHg'],
      ['total_cholesterol', [[60, '218'], [30, '210'], [7, '202']], 'mg/dL'],
      ['hdl_cholesterol', [[60, '44'], [30, '46'], [7, '49']], 'mg/dL'],
    ];
    let created = 0;
    for (const [code, readings, unit] of syntheticSeries) {
      for (const [daysAgo, value] of readings) {
        const record: ObservationRecord = {
          id: uuid(), user_id: user.id, code, value, unit,
          observed_at: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString(),
          source: 'manual', archived_at: null, synthetic_demo: true,
        };
        await putRecord(STORES.observations, record);
        created += 1;
      }
    }

    const condition: ConditionRecord = {
      id: uuid(), user_id: user.id, code: 'hypertension',
      display_name: 'Hipertensión arterial primaria (dato sintético)',
      status: 'active', source: 'self_reported', onset_date: null, recorded_at: nowISO(),
    };
    await putRecord(STORES.conditions, condition);
    await recordAudit(user.id, 'demo.synthetic_workspace_seeded', 'demo_workspace', 'CV-ELIGIBLE-01', { observation_count: created, condition_count: 1, profile_age_years: 55 });
    return {
      message: 'Se creó un expediente enteramente sintético. Revise los datos antes de generar una estimación.',
      demo_pack: 'CV-ELIGIBLE-01',
      profile_created: true,
      observations_created: created,
      conditions_created: 1,
      cardiovascular_events_created: 0,
    };
  },

  /**
   * Vaciar el expediente conservando la cuenta y el historial de
   * consentimientos: elimina el perfil, las observaciones (incluidas las
   * archivadas), las condiciones, los antecedentes y las estimaciones
   * guardadas. Tras el vaciado, la carga guiada sintética vuelve a estar
   * disponible porque el expediente regresa a su estado inicial.
   */
  async clearExpediente(): Promise<{ message: string; cleared: { profile: number; observations: number; health_conditions: number; cardiovascular_events: number; risk_calculations: number } }> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const [observations, conditions, events, calculations, profile] = await Promise.all([
      getAllByUser<ObservationRecord>(STORES.observations, user.id),
      getAllByUser<ConditionRecord>(STORES.conditions, user.id),
      getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id),
      getAllByUser<RiskCalculationRecord>(STORES.riskCalculations, user.id),
      getRecord<ProfileRecord>(STORES.profiles, user.id),
    ]);
    await deleteAllByUser<ObservationRecord>(STORES.observations, user.id);
    await deleteAllByUser<ConditionRecord>(STORES.conditions, user.id);
    await deleteAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id);
    await deleteAllByUser<RiskCalculationRecord>(STORES.riskCalculations, user.id);
    if (profile) await deleteRecord(STORES.profiles, user.id);
    const cleared = {
      profile: profile ? 1 : 0,
      observations: observations.length,
      health_conditions: conditions.length,
      cardiovascular_events: events.length,
      risk_calculations: calculations.length,
    };
    await recordAudit(user.id, 'expediente.cleared', 'expediente', user.id, cleared);
    return {
      message: 'El expediente quedó vacío. La cuenta y el consentimiento se conservan; puedes volver a cargar datos o el expediente sintético.',
      cleared,
    };
  },

  async requestPasswordReset(email: string): Promise<{ message: string; reset_url?: string }> {
    const normalised = normaliseEmail(email);
    const users = await getAllRecordsByPredicate<UserRecord>(STORES.users, (user) => user.email === normalised);
    const user = users[0];
    if (!user) {
      return { message: 'Si existe una cuenta con ese correo en este navegador, se generó un enlace de restablecimiento.' };
    }
    const token = randomToken(24);
    const record: ActionTokenRecord = {
      token, user_id: user.id, purpose: 'password_reset',
      expires_at: new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000).toISOString(),
    };
    await putRecord(STORES.actionTokens, record);
    await recordAudit(user.id, 'account.password_reset_requested', 'user', user.id);
    return {
      message: `Se generó un enlace de restablecimiento local, válido ${RESET_TOKEN_MINUTES} minutos. Ábrelo en este navegador para continuar.`,
      reset_url: `${window.location.origin}/reset-password#token=${token}`,
    };
  },

  async resetPassword(token: string, new_password: string): Promise<{ message: string }> {
    if (!token) throw new LocalApiError('El enlace de restablecimiento no contiene un token válido.', 'invalid_action_token');
    const record = await getRecord<ActionTokenRecord>(STORES.actionTokens, token);
    if (!record || record.purpose !== 'password_reset') {
      throw new LocalApiError('El enlace no es válido', 'invalid_action_token');
    }
    if (record.expires_at <= nowISO()) {
      await deleteRecord(STORES.actionTokens, token);
      throw new LocalApiError('El enlace no es válido o ha expirado', 'expired_action_token');
    }
    const hash = await hashPassword(new_password);
    const user = await getRecord<UserRecord>(STORES.users, record.user_id);
    if (!user) throw new LocalApiError('El enlace no es válido', 'invalid_action_token');
    await putRecord<UserRecord>(STORES.users, { ...user, password: hash });
    await deleteRecord(STORES.actionTokens, token);
    await deleteAllByUser<SessionRecord>(STORES.sessions, user.id);
    await recordAudit(user.id, 'account.password_reset', 'user', user.id);
    return { message: 'Contraseña actualizada. Ya puede iniciar sesión con la nueva contraseña.' };
  },

  /**
   * Derecho de supresión: elimina la cuenta y todo el expediente de este
   * navegador (sesiones, consentimientos, perfil, observaciones, condiciones,
   * antecedentes, cálculos y auditoría). No hay copia en ningún servidor.
   */
  async deleteAccount(): Promise<{ message: string }> {
    const user = await requireUser();
    await deleteAllByUser<SessionRecord>(STORES.sessions, user.id);
    await deleteAllByUser<ActionTokenRecord>(STORES.actionTokens, user.id);
    await deleteAllByUser<ConsentEventRecord>(STORES.consentEvents, user.id);
    await deleteAllByUser<ObservationRecord>(STORES.observations, user.id);
    await deleteAllByUser<ConditionRecord>(STORES.conditions, user.id);
    await deleteAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id);
    await deleteAllByUser<RiskCalculationRecord>(STORES.riskCalculations, user.id);
    await deleteAllByUser<AuditEventRecord>(STORES.auditEvents, user.id);
    await deleteRecord(STORES.profiles, user.id);
    await deleteRecord(STORES.users, user.id);
    accessToken = null;
    writeStoredSession(null);
    return { message: 'La cuenta y todos los datos asociados fueron eliminados de este navegador.' };
  },

  /** Derecho de acceso/portabilidad: exportación completa del expediente. */
  async exportWorkspace(): Promise<Record<string, unknown>> {
    const user = await requireUser();
    const [profile, observations, conditions, events, calculations, consents] = await Promise.all([
      getRecord<ProfileRecord>(STORES.profiles, user.id),
      getAllByUser<ObservationRecord>(STORES.observations, user.id),
      getAllByUser<ConditionRecord>(STORES.conditions, user.id),
      getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id),
      getAllByUser<RiskCalculationRecord>(STORES.riskCalculations, user.id),
      getAllByUser<ConsentEventRecord>(STORES.consentEvents, user.id),
    ]);
    return {
      exported_at: nowISO(),
      account: { email: user.email, created_at: user.created_at, notice_version: user.account_notice.version },
      profile,
      observations,
      conditions,
      cardiovascular_events: events,
      risk_calculations: calculations,
      consent_events: consents,
    };
  },
};

// ─── Cálculos de riesgo (SCORE2-PURE) ───────────────────────────────

function profileJson(profile: ProfileRecord, events: CardiovascularEventRecord[]): ProfilePayload {
  return {
    date_of_birth: profile.date_of_birth,
    sex_for_reference_model: profile.sex_for_reference_model,
    country_code: profile.country_code,
    smoking_status: profile.smoking_status,
    has_hypertension_diagnosis: profile.has_hypertension_diagnosis,
    hypertension_type: profile.hypertension_type,
    has_diabetes_diagnosis: profile.has_diabetes_diagnosis,
    has_chronic_kidney_disease: profile.has_chronic_kidney_disease,
    care_route: calculateCareRoute(events.map((event) => event.event_type)),
    route_note: 'Ruta informativa derivada de antecedentes declarados; no constituye diagnóstico ni clasificación clínica.',
  };
}

function validateProfile(payload: ProfilePayload): Omit<ProfileRecord, 'user_id' | 'updated_at'> {
  const allowed = new Set(['date_of_birth', 'sex_for_reference_model', 'country_code', 'smoking_status',
    'has_hypertension_diagnosis', 'hypertension_type', 'has_diabetes_diagnosis', 'has_chronic_kidney_disease', 'care_route', 'route_note']);
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) throw new LocalApiError('El perfil contiene campos no permitidos', 'invalid_profile');
  }
  const result = { ...payload } as Partial<ProfileRecord>;
  if (result.date_of_birth) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(result.date_of_birth)) {
      throw new LocalApiError('La fecha de nacimiento debe tener formato AAAA-MM-DD', 'invalid_profile');
    }
    const today = new Date();
    if (result.date_of_birth > today.toISOString().slice(0, 10) || result.date_of_birth < '1900-01-01' || calculateAge(result.date_of_birth, today) < 18) {
      throw new LocalApiError('La fecha de nacimiento está fuera del rango permitido para una cuenta de personas adultas', 'invalid_profile');
    }
  } else {
    result.date_of_birth = null;
  }
  const sex = result.sex_for_reference_model ?? null;
  if (![null, 'female', 'male', 'not_specified'].includes(sex as string | null)) {
    throw new LocalApiError('El valor de sexo para referencia no es válido', 'invalid_profile');
  }
  result.sex_for_reference_model = sex === ('' as unknown) ? null : (sex as ProfileRecord['sex_for_reference_model']);
  const country = result.country_code ?? 'CO';
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new LocalApiError('El código de país debe tener dos letras mayúsculas', 'invalid_profile');
  }
  result.country_code = country;
  const smoking = result.smoking_status ?? 'unknown';
  if (!['never', 'former', 'current', 'unknown'].includes(smoking)) {
    throw new LocalApiError('La categoría de tabaquismo no es válida', 'invalid_profile');
  }
  result.smoking_status = smoking;
  for (const field of ['has_hypertension_diagnosis', 'has_diabetes_diagnosis', 'has_chronic_kidney_disease'] as const) {
    const value = result[field];
    if (value !== undefined && value !== null && typeof value !== 'boolean') {
      throw new LocalApiError(`${field} debe ser verdadero, falso o no informado`, 'invalid_profile');
    }
    result[field] = (value ?? null) as boolean | null;
  }
  const hypertensionType = result.hypertension_type ?? 'unknown';
  if (!['primary', 'secondary', 'unknown'].includes(hypertensionType)) {
    throw new LocalApiError('El tipo de hipertensión debe ser primary, secondary o unknown', 'invalid_profile');
  }
  if (result.has_hypertension_diagnosis !== true && hypertensionType !== 'unknown') {
    throw new LocalApiError('El tipo de hipertensión solo se registra cuando existe diagnóstico declarado', 'invalid_profile');
  }
  result.hypertension_type = hypertensionType;
  return result as Omit<ProfileRecord, 'user_id' | 'updated_at'>;
}

function validateObservation(payload: ObservationInput): Omit<ObservationRecord, 'id' | 'user_id' | 'archived_at' | 'synthetic_demo'> {
  const code = payload.code;
  if (typeof code !== 'string' || !(code in OBSERVATION_UNITS)) {
    throw new LocalApiError('El tipo de observación no está permitido', 'invalid_observation');
  }
  const unit = payload.unit;
  if (typeof unit !== 'string' || !OBSERVATION_UNITS[code].includes(unit)) {
    throw new LocalApiError('La unidad no corresponde al tipo de observación', 'invalid_observation');
  }
  const number = Number(payload.value);
  if (!Number.isFinite(number) || number < 0 || number > 1000000) {
    throw new LocalApiError('El valor está fuera del rango técnico admitido', 'invalid_observation');
  }
  const observed = new Date(payload.observed_at);
  if (Number.isNaN(observed.getTime()) || !/[Zz]|[+-]\d{2}:\d{2}$/.test(payload.observed_at)) {
    throw new LocalApiError('La fecha debe estar en formato ISO 8601 con zona horaria', 'invalid_observation');
  }
  if (observed.getTime() > Date.now()) {
    throw new LocalApiError('La fecha de observación no puede estar en el futuro', 'invalid_observation');
  }
  const source = payload.source ?? 'manual';
  if (typeof source !== 'string' || !OBSERVATION_SOURCES.has(source)) {
    throw new LocalApiError('El origen de la observación no está permitido', 'invalid_observation');
  }
  return { code, value: String(number), unit, observed_at: observed.toISOString(), source };
}

type Score2Eligibility = {
  age: number;
  profile: ProfileRecord;
  chronic_kidney_disease_declared: boolean | null;
  /** 'secondary' cuando el expediente registra antecedente cardiovascular o
   *  enfermedad coronaria/periférica declarada: el cálculo se permite y se
   *  guarda con ese contexto, que la interfaz explica en lugar de bloquear. */
  prevention_context: 'primary' | 'secondary';
};

async function score2Eligibility(user: UserRecord): Promise<Score2Eligibility> {
  const profile = await getRecord<ProfileRecord>(STORES.profiles, user.id);
  if (!profile) throw new LocalApiError('Complete el perfil cardiovascular antes de calcular el riesgo', 'score2_profile_required');
  if (profile.country_code !== 'CO') throw new LocalApiError('Esta implementación corresponde a la recalibración SCORE2-PURE para Colombia', 'score2_country_not_supported');
  if (!profile.date_of_birth) throw new LocalApiError('Registre la fecha de nacimiento', 'score2_birth_date_required');
  const age = calculateAge(profile.date_of_birth);
  if (age < 40 || age > 69) throw new LocalApiError('SCORE2-PURE está delimitado a personas de 40 a 69 años', 'score2_age_outside_range');
  if (profile.sex_for_reference_model !== 'female' && profile.sex_for_reference_model !== 'male') {
    throw new LocalApiError('Seleccione sexo femenino o masculino para la referencia del modelo', 'score2_sex_required');
  }
  // Cualquier tipo de hipertensión declarada (primaria, secundaria o en estudio)
  // permite calcular: la estimación usa los factores registrados y la interfaz
  // añade las advertencias correspondientes al tipo declarado.
  if (profile.has_hypertension_diagnosis !== true) {
    throw new LocalApiError('Se requiere diagnóstico declarado de hipertensión arterial (primaria, secundaria o en estudio) para usar este modelo', 'score2_hypertension_required');
  }
  if (profile.has_diabetes_diagnosis !== false) {
    throw new LocalApiError('SCORE2 no debe aplicarse a personas con diabetes; confirme que no existe este diagnóstico', 'score2_diabetes_not_supported');
  }
  if (!['never', 'former', 'current'].includes(profile.smoking_status)) {
    throw new LocalApiError('Registre el estado de tabaquismo', 'score2_smoking_status_required');
  }
  const priorEvents = await getAllByUser<CardiovascularEventRecord>(STORES.cardiovascularEvents, user.id);
  const conditions = await getAllByUser<ConditionRecord>(STORES.conditions, user.id);
  // La diabetes declarada como condición sigue excluida: SCORE2 no es el modelo
  // de riesgo para personas con diabetes.
  const diabetesConditions = new Set(['diabetes_type_1', 'diabetes_type_2']);
  if (conditions.some((condition) => diabetesConditions.has(condition.code))) {
    throw new LocalApiError('SCORE2 no debe aplicarse a personas con diabetes; confirme que no existe este diagnóstico', 'score2_diabetes_not_supported');
  }
  // Los antecedentes cardiovasculares (incluido «other») y la enfermedad
  // coronaria o arterial periférica declarada activan el contexto de prevención
  // secundaria: el cálculo se permite, se guarda con ese contexto y la interfaz
  // explica que las guías clasifican la ECV establecida como riesgo muy alto
  // por definición (ESC 2021).
  const establishedCvd = priorEvents.length > 0
    || conditions.some((condition) => condition.code === 'coronary_artery_disease' || condition.code === 'peripheral_arterial_disease');
  const ckdCondition = conditions.some((condition) => condition.code === 'chronic_kidney_disease');
  const ckdDeclared = profile.has_chronic_kidney_disease === true || ckdCondition
    ? true
    : profile.has_chronic_kidney_disease;
  return { age, profile, chronic_kidney_disease_declared: ckdDeclared, prevention_context: establishedCvd ? 'secondary' : 'primary' };
}

export const riskApi = {
  async calculateScore2Pure(payload: Score2PureInput): Promise<{ calculation: RiskCalculation }> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const requiredFields = ['systolic_bp_mmhg', 'total_cholesterol', 'total_cholesterol_unit',
      'hdl_cholesterol', 'hdl_cholesterol_unit', 'current_statin_use'];
    const allowedFields = new Set([...requiredFields, 'measurement_observation_ids']);
    for (const field of Object.keys(payload)) {
      if (!allowedFields.has(field)) {
        throw new LocalApiError('Se requieren presión sistólica, colesterol total y HDL con sus unidades; solo se admite además la referencia opcional a observaciones propias', 'invalid_score2_payload');
      }
    }
    for (const field of requiredFields) {
      if (!(field in payload)) {
        throw new LocalApiError('Se requieren presión sistólica, colesterol total y HDL con sus unidades; solo se admite además la referencia opcional a observaciones propias', 'invalid_score2_payload');
      }
    }
    if (typeof payload.current_statin_use !== 'boolean') {
      throw new LocalApiError('Indique si actualmente utiliza estatinas', 'invalid_score2_statin_status');
    }

    const measurementFields: Record<Score2MeasurementField, [string, string[], string, string | null]> = {
      systolic_bp_mmhg: ['systolic_blood_pressure', ['mmHg'], 'systolic_bp_mmhg', null],
      total_cholesterol: ['total_cholesterol', ['mg/dL', 'mmol/L'], 'total_cholesterol', 'total_cholesterol_unit'],
      hdl_cholesterol: ['hdl_cholesterol', ['mg/dL', 'mmol/L'], 'hdl_cholesterol', 'hdl_cholesterol_unit'],
    };
    const observationIds = payload.measurement_observation_ids ?? {};
    const calculationValues: Record<string, unknown> = { ...payload };
    const measurementSources: Partial<Record<Score2MeasurementField, MeasurementSourceSnapshot>> = {};
    for (const field of Object.keys(measurementFields) as Score2MeasurementField[]) {
      const [expectedCode, acceptedUnits, valueKey, unitKey] = measurementFields[field];
      const observationId = observationIds[field];
      if (observationId === undefined || observationId === null) {
        measurementSources[field] = {
          source_type: 'manual',
          recorded_value: String(payload[field as 'systolic_bp_mmhg' | 'total_cholesterol' | 'hdl_cholesterol']),
          recorded_unit: (unitKey ? payload[unitKey as 'total_cholesterol_unit' | 'hdl_cholesterol_unit'] : 'mmHg') as string,
        };
        continue;
      }
      // Nunca se confía en el valor del cliente cuando la medición declara
      // provenir de una observación: se resuelve desde el expediente propio.
      const observation = await getRecord<ObservationRecord>(STORES.observations, observationId);
      if (!observation || observation.user_id !== user.id || observation.code !== expectedCode
        || observation.archived_at !== null || !acceptedUnits.includes(observation.unit)) {
        throw new LocalApiError('Una observación seleccionada no está disponible para este expediente o no utiliza una unidad admitida', 'invalid_score2_observation_source');
      }
      calculationValues[valueKey] = Number(observation.value);
      if (unitKey) calculationValues[unitKey] = observation.unit;
      measurementSources[field] = {
        source_type: 'observation',
        observation_id: observation.id,
        observed_at: observation.observed_at,
        recorded_source: observation.source,
        recorded_value: observation.value,
        recorded_unit: observation.unit,
        synthetic_demo: observation.synthetic_demo,
      };
    }

    const eligibility = await score2Eligibility(user);
    const result = calculateScore2Pure({
      age: eligibility.age,
      sex: eligibility.profile.sex_for_reference_model as 'female' | 'male',
      current_smoker: eligibility.profile.smoking_status === 'current',
      systolic_bp_mmhg: calculationValues.systolic_bp_mmhg,
      total_cholesterol: calculationValues.total_cholesterol,
      total_cholesterol_unit: calculationValues.total_cholesterol_unit,
      hdl_cholesterol: calculationValues.hdl_cholesterol,
      hdl_cholesterol_unit: calculationValues.hdl_cholesterol_unit,
    });

    const record: RiskCalculationRecord = {
      id: uuid(), user_id: user.id,
      model_code: SCORE2_MODEL_CODE, model_version: SCORE2_MODEL_VERSION,
      risk_percent: Math.round(result.risk_percent * 10000) / 10000,
      horizon_years: 10,
      input_snapshot: {
        age_years: result.age,
        sex_for_reference_model: result.sex,
        smoking_status: eligibility.profile.smoking_status,
        systolic_bp_mmhg: result.systolic_bp_mmhg,
        total_cholesterol_mmol_l: result.total_cholesterol_mmol_l,
        hdl_cholesterol_mmol_l: result.hdl_cholesterol_mmol_l,
        uncalibrated_score2_percent: Math.round(result.uncalibrated_probability * 10000) / 10000,
        high_risk_region_score2_percent: Math.round(result.high_risk_region_probability * 10000) / 10000,
        colombia_correction_factor: result.correction_factor,
        hypertension_declared: true,
        hypertension_type: eligibility.profile.hypertension_type,
        prevention_context: eligibility.prevention_context,
        diabetes_declared: false,
        chronic_kidney_disease_declared: eligibility.chronic_kidney_disease_declared,
        current_statin_use: payload.current_statin_use,
        country_code: 'CO',
        measurement_sources: measurementSources,
      },
      computed_at: nowISO(),
    };
    await putRecord(STORES.riskCalculations, record);
    await recordAudit(user.id, 'risk.score2_pure.calculated', 'risk_calculation', record.id, { model_code: SCORE2_MODEL_CODE, model_version: SCORE2_MODEL_VERSION });
    return { calculation: riskCalculationJson(record) };
  },

  async riskHistory(): Promise<{ items: RiskCalculation[] }> {
    const user = await requireUser();
    await requireHealthConsent(user.id);
    const rows = await getAllByUser<RiskCalculationRecord>(STORES.riskCalculations, user.id);
    rows.sort((a, b) => b.computed_at.localeCompare(a.computed_at));
    return { items: rows.slice(0, 50).map(riskCalculationJson) };
  },
};

function riskCalculationJson(record: RiskCalculationRecord): RiskCalculation {
  return {
    id: record.id,
    model_code: record.model_code,
    model_version: record.model_version,
    risk_percent: record.risk_percent,
    horizon_years: record.horizon_years,
    computed_at: record.computed_at,
    inputs: record.input_snapshot as unknown as RiskCalculation['inputs'],
  };
}

/** Búsqueda por predicado sobre un almacén (los volúmenes personales son pequeños). */
async function getAllRecordsByPredicate<T>(store: Parameters<typeof getAllRecords>[0], predicate: (record: T) => boolean): Promise<T[]> {
  const all = await getAllRecords<T>(store);
  return all.filter(predicate);
}
