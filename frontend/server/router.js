/**
 * Router de la API serverless del modo servidor (versión alterna).
 *
 * Implementa, sobre PostgreSQL, la misma superficie del cliente HTTP que el
 * modo local (frontend/src/local/localApi.ts) y el backend Flask: mismas
 * rutas, mismas formas de respuesta y los mismos mensajes y códigos de
 * error exactos, de modo que la interfaz de React no cambia.
 *
 * Garantías de diseño (equivalentes al modo local):
 * - Aislamiento por cuenta: toda consulta filtra por user_id.
 * - El expediente requiere consentimiento explícito activo.
 * - Nunca se confía en un valor del cliente cuando la medición declara
 *   provenir de una observación almacenada: se resuelve desde la base de
 *   datos con verificación de propiedad.
 * - Auditoría de acciones sin copiar valores clínicos.
 * - Tokens opacos: solo se guarda su SHA-256; contraseñas con scrypt.
 */

import crypto from 'node:crypto';
import { createDb } from './lib/db.js';
import {
  ApiError, sendJson, sendError, readJsonBody, parseCookies,
} from './lib/http.js';
import {
  randomToken, sha256Hex, hashPassword, verifyPassword, dummyVerifyPassword, validatePassword,
  SESSION_DAYS, RESET_TOKEN_MINUTES, sessionCookies, clearedSessionCookies, AuthError,
} from './lib/auth.js';
import {
  getAccountNotice, getHealthNotice,
} from './lib/notices.js';
import {
  DomainError, OBSERVATION_UNITS, EVENT_TYPES, CONDITION_CODES, EVENT_SOURCES, CONDITION_SOURCES,
  nowISO, normaliseEmail, isoDateValue, calculateAge, calculateCareRoute, CARE_ROUTE_NOTE,
  validateProfile, validateObservation,
} from './lib/domain.js';
import {
  calculateScore2Pure, Score2ValidationError, SCORE2_MODEL_CODE, SCORE2_MODEL_VERSION,
} from './lib/score2.js';

const ACCESS_TOKEN_SECONDS = SESSION_DAYS * 24 * 60 * 60;

function randomUUID() {
  return crypto.randomUUID();
}

function requestOrigin(req) {
  if (process.env.PUBLIC_BASE_URL && /^https:\/\//.test(process.env.PUBLIC_BASE_URL)) {
    return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  }
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost';
  return `https://${host}`;
}

/** jsonb llega como objeto (pg/pg-mem) o como cadena; se normaliza. */
function jsonbValue(value) {
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return value; }
  }
  return value ?? null;
}

async function recordAudit(db, userId, action, entityType, entityId, details) {
  await db.query(
    'INSERT INTO audit_events (id, user_id, action, entity_type, entity_id, details, at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)',
    [randomUUID(), userId, action, entityType, entityId ?? null, details ? JSON.stringify(details) : null, nowISO()],
  );
}

/** Autenticación por token opaco (Bearer) con validación CSRF opcional. */
async function authenticate(db, req, { csrf = false } = {}) {
  const header = String(req.headers?.authorization || '');
  if (!header.startsWith('Bearer ')) {
    throw new ApiError(401, 'authentication_required', 'Se requiere autenticación');
  }
  const tokenHash = sha256Hex(header.slice(7).trim());
  const { rows } = await db.query(
    'SELECT s.user_id, s.csrf_token_hash, s.expires_at, u.email, u.status FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1',
    [tokenHash],
  );
  const session = rows[0];
  if (!session || session.status !== 'active' || session.expires_at <= nowISO()) {
    throw new ApiError(401, 'session_revoked', 'La sesión ya no está activa');
  }
  if (csrf) {
    const headerToken = req.headers?.['x-csrf-token'];
    if (!headerToken || sha256Hex(String(headerToken)) !== session.csrf_token_hash) {
      throw new ApiError(403, 'csrf_required', 'La validación CSRF no coincide; recarga la página e inténtalo de nuevo');
    }
  }
  return { userId: session.user_id, email: session.email };
}

async function requireHealthConsent(db, userId) {
  const { rows } = await db.query(
    'SELECT action, explicit FROM consent_events WHERE user_id = $1 AND scope = $2 ORDER BY recorded_at DESC, id DESC LIMIT 1',
    [userId, 'health'],
  );
  const latest = rows[0];
  if (!(latest && latest.action === 'granted' && latest.explicit === true)) {
    throw new ApiError(403, 'health_data_consent_required', 'Se requiere consentimiento explícito para acceder al expediente de salud');
  }
}

function profileJson(profile, eventTypes) {
  return {
    date_of_birth: profile.date_of_birth,
    sex_for_reference_model: profile.sex_for_reference_model,
    country_code: profile.country_code,
    smoking_status: profile.smoking_status,
    has_hypertension_diagnosis: profile.has_hypertension_diagnosis,
    hypertension_type: profile.hypertension_type,
    has_diabetes_diagnosis: profile.has_diabetes_diagnosis,
    has_chronic_kidney_disease: profile.has_chronic_kidney_disease,
    care_route: calculateCareRoute(eventTypes),
    route_note: CARE_ROUTE_NOTE,
  };
}

function riskCalculationJson(row) {
  return {
    id: row.id,
    model_code: row.model_code,
    model_version: row.model_version,
    risk_percent: row.risk_percent,
    horizon_years: row.horizon_years,
    computed_at: row.computed_at,
    inputs: jsonbValue(row.input_snapshot),
  };
}

// ─── Manejadores ────────────────────────────────────────────────────────

async function getConfig({ res }) {
  sendJson(res, 200, { mode: 'server', app: 'psiquikam-risk', api: 'serverless-v1' });
}

async function getAccountPrivacyNotice({ res }) {
  sendJson(res, 200, getAccountNotice());
}

async function getHealthDataNotice({ res }) {
  sendJson(res, 200, getHealthNotice());
}

async function register({ db, req, res }) {
  const body = await readJsonBody(req);
  if (body.account_notice_accepted !== true) {
    throw new ApiError(400, 'account_notice_required', 'Debe aceptar el aviso de tratamiento de datos para crear una cuenta');
  }
  if (body.adult_attested !== true) {
    throw new ApiError(400, 'adult_attestation_required', 'El registro está limitado a personas adultas');
  }
  const email = normaliseEmail(body.email);
  const password = validatePassword(body.password); // Misma regla 12-256 que el modo local.
  const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) {
    throw new ApiError(409, 'email_already_registered', 'Ya existe una cuenta con ese correo electrónico en este servidor. Inicie sesión o restablezca la contraseña.');
  }
  const passwordHash = await hashPassword(password);
  const notice = getAccountNotice();
  const id = randomUUID();
  const now = nowISO();
  try {
    await db.query(
      'INSERT INTO users (id, email, password_hash, status, adult_attested_at, account_notice_version, account_notice_sha256, created_at, last_login_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, email, passwordHash, 'active', now, notice.version, notice.sha256, now, null],
    );
  } catch (error) {
    if (error && (error.code === '23505' || String(error.message || '').includes('duplicate key'))) {
      throw new ApiError(409, 'email_already_registered', 'Ya existe una cuenta con ese correo electrónico en este servidor. Inicie sesión o restablezca la contraseña.');
    }
    throw error;
  }
  await recordAudit(db, id, 'account.registered', 'user', id, { notice_version: notice.version });
  // Sin SMTP en el despliegue gratuito: la cuenta nace activa, como en el modo local.
  sendJson(res, 201, { message: 'Cuenta creada en el servidor. Ya puede iniciar sesión; esta versión no requiere verificación por correo electrónico.' });
}

async function resendVerification({ db, req, res }) {
  const body = await readJsonBody(req);
  normaliseEmail(body.email);
  sendJson(res, 200, { message: 'En esta versión las cuentas se activan al crearlas; no se requiere verificación por correo electrónico.' });
}

async function verifyEmail({ req, res }) {
  const body = await readJsonBody(req);
  if (!body.token) throw new ApiError(400, 'invalid_action_token', 'El enlace de verificación no contiene un token válido.');
  sendJson(res, 200, { message: 'En esta versión la cuenta ya se encuentra activa; no se requiere verificación por correo electrónico.' });
}

async function login({ db, req, res }) {
  const body = await readJsonBody(req);
  const email = normaliseEmail(body.email);
  const { rows } = await db.query('SELECT id, email, password_hash, status FROM users WHERE email = $1', [email]);
  const user = rows[0] ?? null;
  const valid = user ? await verifyPassword(user.password_hash, String(body.password ?? '')) : false;
  if (!user || !valid || user.status !== 'active') {
    await dummyVerifyPassword(); // Retraso uniforme: no se revela si la cuenta existe.
    throw new ApiError(401, 'invalid_credentials', 'Correo o contraseña no válidos');
  }
  const refreshToken = randomToken(32);
  const csrfToken = randomToken(24);
  const now = nowISO();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.query(
    'INSERT INTO auth_sessions (token_hash, user_id, csrf_token_hash, created_at, last_seen_at, expires_at) VALUES ($1,$2,$3,$4,$5,$6)',
    [sha256Hex(refreshToken), user.id, sha256Hex(csrfToken), now, now, expiresAt],
  );
  await db.query('UPDATE users SET last_login_at = $2 WHERE id = $1', [user.id, now]);
  await recordAudit(db, user.id, 'account.login', 'user', user.id, null);
  res.setHeader('Set-Cookie', sessionCookies(refreshToken, csrfToken, ACCESS_TOKEN_SECONDS));
  sendJson(res, 200, { access_token: refreshToken });
}

async function refresh({ db, req, res }) {
  const cookies = parseCookies(req.headers?.cookie);
  const raw = cookies.refresh_token || null;
  const csrfHeader = req.headers?.['x-csrf-token'];
  const session = raw
    ? (await db.query(
      'SELECT s.user_id, s.csrf_token_hash, s.expires_at, u.status FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1',
      [sha256Hex(raw)],
    )).rows[0]
    : null;
  if (!session || session.status !== 'active' || session.expires_at <= nowISO()
    || !csrfHeader || sha256Hex(String(csrfHeader)) !== session.csrf_token_hash) {
    res.setHeader('Set-Cookie', clearedSessionCookies());
    throw new ApiError(401, 'refresh_session_invalid', 'La sesión no está disponible o expiró; inicie sesión de nuevo');
  }
  // Ventana deslizante de 14 días, idéntica al modo local.
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.query('UPDATE auth_sessions SET expires_at = $2, last_seen_at = $3 WHERE token_hash = $1', [sha256Hex(raw), expiresAt, nowISO()]);
  sendJson(res, 200, { access_token: raw });
}

async function logout({ db, req, res }) {
  const header = String(req.headers?.authorization || '');
  let raw = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!raw) raw = parseCookies(req.headers?.cookie).refresh_token || null;
  if (raw) {
    await db.query('DELETE FROM auth_sessions WHERE token_hash = $1', [sha256Hex(raw)]);
  }
  res.setHeader('Set-Cookie', clearedSessionCookies());
  sendJson(res, 200, { message: 'Sesión cerrada.' });
}

async function requestPasswordReset({ db, req, res }) {
  const body = await readJsonBody(req);
  const email = normaliseEmail(body.email);
  const { rows } = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user) {
    // No se revela la existencia de la cuenta.
    sendJson(res, 200, { message: 'Si existe una cuenta con ese correo, se generó un enlace de restablecimiento.' });
    return;
  }
  const token = randomToken(24);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000).toISOString();
  await db.query('DELETE FROM action_tokens WHERE user_id = $1 AND purpose = $2', [user.id, 'password_reset']);
  await db.query(
    'INSERT INTO action_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3,$4)',
    [sha256Hex(token), user.id, 'password_reset', expiresAt],
  );
  await recordAudit(db, user.id, 'account.password_reset_requested', 'user', user.id, null);
  // Sin SMTP en el despliegue gratuito: el enlace se devuelve en la respuesta
  // (mismo comportamiento que el modo local) y es de un solo uso.
  sendJson(res, 200, {
    message: `Se generó un enlace de restablecimiento, válido ${RESET_TOKEN_MINUTES} minutos. Ábrelo para continuar.`,
    reset_url: `${requestOrigin(req)}/reset-password#token=${token}`,
  });
}

async function resetPassword({ db, req, res }) {
  const body = await readJsonBody(req);
  if (!body.token) throw new ApiError(400, 'invalid_action_token', 'El enlace de restablecimiento no contiene un token válido.');
  const tokenHash = sha256Hex(String(body.token));
  const { rows } = await db.query('SELECT user_id, purpose, expires_at FROM action_tokens WHERE token_hash = $1', [tokenHash]);
  const record = rows[0];
  if (!record || record.purpose !== 'password_reset') {
    throw new ApiError(400, 'invalid_action_token', 'El enlace no es válido');
  }
  if (record.expires_at <= nowISO()) {
    await db.query('DELETE FROM action_tokens WHERE token_hash = $1', [tokenHash]);
    throw new ApiError(400, 'expired_action_token', 'El enlace no es válido o ha expirado');
  }
  const password = validatePassword(body.new_password);
  const passwordHash = await hashPassword(password);
  const { rows: userRows } = await db.query('SELECT id FROM users WHERE id = $1', [record.user_id]);
  if (userRows.length === 0) throw new ApiError(400, 'invalid_action_token', 'El enlace no es válido');
  await db.query('UPDATE users SET password_hash = $2 WHERE id = $1', [record.user_id, passwordHash]);
  await db.query('DELETE FROM action_tokens WHERE token_hash = $1', [tokenHash]);
  // El restablecimiento revoca todas las sesiones activas.
  await db.query('DELETE FROM auth_sessions WHERE user_id = $1', [record.user_id]);
  await recordAudit(db, record.user_id, 'account.password_reset', 'user', record.user_id, null);
  sendJson(res, 200, { message: 'Contraseña actualizada. Ya puede iniciar sesión con la nueva contraseña.' });
}

async function me({ db, req, res }) {
  const auth = await authenticate(db, req);
  sendJson(res, 200, { user: { id: auth.userId, email: auth.email, status: 'active' } });
}

async function listConsents({ db, req, res }) {
  const auth = await authenticate(db, req);
  const { rows } = await db.query(
    'SELECT action, notice_version, recorded_at FROM consent_events WHERE user_id = $1 ORDER BY recorded_at DESC LIMIT 20',
    [auth.userId],
  );
  const latest = rows[0];
  sendJson(res, 200, {
    active: Boolean(latest && latest.action === 'granted'),
    notice: getHealthNotice(),
    items: rows.map((row) => ({ action: row.action, notice_version: row.notice_version, recorded_at: row.recorded_at })),
  });
}

async function recordConsent({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  const body = await readJsonBody(req);
  if (body.action !== 'granted' && body.action !== 'withdrawn') {
    throw new ApiError(400, 'invalid_consent_action', 'La acción de consentimiento no es válida');
  }
  const notice = getHealthNotice();
  const id = randomUUID();
  await db.query(
    'INSERT INTO consent_events (id, user_id, scope, action, notice_version, notice_sha256, purposes, explicit, recorded_at) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)',
    [id, auth.userId, 'health', body.action, notice.version, notice.sha256, JSON.stringify(['personal_health_record']), true, nowISO()],
  );
  await recordAudit(db, auth.userId, `consent.${body.action}`, 'consent_event', id, { notice_version: notice.version });
  sendJson(res, 201, { message: body.action === 'granted' ? 'Consentimiento registrado.' : 'Retiro registrado.' });
}

async function getProfile({ db, req, res }) {
  const auth = await authenticate(db, req);
  await requireHealthConsent(db, auth.userId);
  const { rows } = await db.query('SELECT * FROM user_profiles WHERE user_id = $1', [auth.userId]);
  const profile = rows[0] ?? null;
  if (!profile) {
    sendJson(res, 200, { profile: null, exists: false });
    return;
  }
  const { rows: eventRows } = await db.query('SELECT event_type FROM cardiovascular_events WHERE user_id = $1', [auth.userId]);
  sendJson(res, 200, { profile: profileJson(profile, eventRows.map((row) => row.event_type)), exists: true });
}

async function saveProfile({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const body = await readJsonBody(req);
  const values = validateProfile(body);
  const { rows: existing } = await db.query('SELECT user_id FROM user_profiles WHERE user_id = $1', [auth.userId]);
  if (existing.length > 0) {
    await db.query(
      'UPDATE user_profiles SET date_of_birth=$2, sex_for_reference_model=$3, country_code=$4, smoking_status=$5, has_hypertension_diagnosis=$6, hypertension_type=$7, has_diabetes_diagnosis=$8, has_chronic_kidney_disease=$9, updated_at=$10 WHERE user_id=$1',
      [auth.userId, values.date_of_birth, values.sex_for_reference_model, values.country_code, values.smoking_status,
        values.has_hypertension_diagnosis ?? null, values.hypertension_type, values.has_diabetes_diagnosis ?? null,
        values.has_chronic_kidney_disease ?? null, nowISO()],
    );
  } else {
    await db.query(
      'INSERT INTO user_profiles (user_id, date_of_birth, sex_for_reference_model, country_code, smoking_status, has_hypertension_diagnosis, hypertension_type, has_diabetes_diagnosis, has_chronic_kidney_disease, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [auth.userId, values.date_of_birth, values.sex_for_reference_model, values.country_code, values.smoking_status,
        values.has_hypertension_diagnosis ?? null, values.hypertension_type, values.has_diabetes_diagnosis ?? null,
        values.has_chronic_kidney_disease ?? null, nowISO()],
    );
  }
  await recordAudit(db, auth.userId, 'profile.updated', 'user_profile', auth.userId, null);
  const { rows: eventRows } = await db.query('SELECT event_type FROM cardiovascular_events WHERE user_id = $1', [auth.userId]);
  sendJson(res, 200, { profile: profileJson({ ...values, user_id: auth.userId }, eventRows.map((row) => row.event_type)) });
}

async function listObservations({ db, req, res }) {
  const auth = await authenticate(db, req);
  await requireHealthConsent(db, auth.userId);
  const { rows } = await db.query(
    'SELECT id, code, value, unit, observed_at, source, synthetic_demo FROM observations WHERE user_id = $1 AND archived_at IS NULL ORDER BY observed_at DESC LIMIT 100',
    [auth.userId],
  );
  sendJson(res, 200, {
    items: rows.map((row) => ({
      id: row.id, code: row.code, value: row.value, unit: row.unit,
      observed_at: row.observed_at, source: row.source, synthetic_demo: row.synthetic_demo === true,
    })),
  });
}

async function addObservation({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const body = await readJsonBody(req);
  const values = validateObservation(body);
  const id = randomUUID();
  await db.query(
    'INSERT INTO observations (id, user_id, code, value, unit, observed_at, source, synthetic_demo, archived_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [id, auth.userId, values.code, values.value, values.unit, values.observed_at, values.source, false, null, nowISO()],
  );
  await recordAudit(db, auth.userId, 'observation.created', 'observation', id, null);
  sendJson(res, 201, { message: 'Observación registrada.' });
}

async function archiveObservation({ db, req, res, params }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const { rows } = await db.query(
    'UPDATE observations SET archived_at = $3 WHERE id = $1 AND user_id = $2 AND archived_at IS NULL RETURNING id',
    [params[0], auth.userId, nowISO()],
  );
  if (rows.length === 0) throw new ApiError(404, 'observation_not_found', 'No se encontró la observación');
  await recordAudit(db, auth.userId, 'observation.archived', 'observation', params[0], null);
  sendJson(res, 200, { message: 'Observación archivada.' });
}

async function listEvents({ db, req, res }) {
  const auth = await authenticate(db, req);
  await requireHealthConsent(db, auth.userId);
  const { rows } = await db.query(
    'SELECT id, event_type, event_date, source, details FROM cardiovascular_events WHERE user_id = $1 ORDER BY (event_date IS NULL), event_date DESC',
    [auth.userId],
  );
  sendJson(res, 200, {
    items: rows.map((row) => ({
      id: row.id, event_type: row.event_type, event_date: row.event_date, source: row.source, details: row.details,
    })),
    care_route: calculateCareRoute(rows.map((row) => row.event_type)),
  });
}

async function addEvent({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const body = await readJsonBody(req);
  const eventType = body.event_type;
  if (typeof eventType !== 'string' || !EVENT_TYPES.has(eventType)) {
    throw new ApiError(400, 'invalid_event_type', 'El tipo de antecedente no está permitido');
  }
  const source = body.source ?? 'self_reported';
  if (typeof source !== 'string' || !EVENT_SOURCES.has(source)) {
    throw new ApiError(400, 'invalid_source', 'El origen del antecedente no está permitido');
  }
  const id = randomUUID();
  await db.query(
    'INSERT INTO cardiovascular_events (id, user_id, event_type, event_date, source, details, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, auth.userId, eventType, isoDateValue(body.event_date), source, null, nowISO()],
  );
  await recordAudit(db, auth.userId, 'cardiovascular_event.created', 'cardiovascular_event', id, null);
  sendJson(res, 201, { message: 'Antecedente declarado registrado.' });
}

async function listConditions({ db, req, res }) {
  const auth = await authenticate(db, req);
  await requireHealthConsent(db, auth.userId);
  const { rows } = await db.query(
    'SELECT id, code, display_name, status, source, onset_date FROM health_conditions WHERE user_id = $1 ORDER BY recorded_at DESC',
    [auth.userId],
  );
  sendJson(res, 200, {
    items: rows.map((row) => ({
      id: row.id, code: row.code, display_name: row.display_name,
      status: row.status, source: row.source, onset_date: row.onset_date,
    })),
  });
}

async function addCondition({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const body = await readJsonBody(req);
  const code = body.code;
  if (typeof code !== 'string' || !CONDITION_CODES.has(code)) {
    throw new ApiError(400, 'invalid_condition_code', 'El código de condición no está permitido');
  }
  const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : body.display_name;
  if (typeof displayName !== 'string' || displayName.length === 0 || displayName.length > 160) {
    throw new ApiError(400, 'invalid_display_name', 'El nombre de la condición es obligatorio y admite máximo 160 caracteres');
  }
  const status = body.status ?? 'active';
  const source = body.source ?? 'self_reported';
  if ((typeof status !== 'string' || !['active', 'resolved', 'unknown'].includes(status))
    || (typeof source !== 'string' || !CONDITION_SOURCES.has(source))) {
    throw new ApiError(400, 'invalid_condition', 'El estado o el origen no son válidos');
  }
  const id = randomUUID();
  await db.query(
    'INSERT INTO health_conditions (id, user_id, code, display_name, status, source, onset_date, recorded_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, auth.userId, code, displayName, status, 'self_reported', isoDateValue(body.onset_date), nowISO()],
  );
  await recordAudit(db, auth.userId, 'health_condition.created', 'health_condition', id, null);
  sendJson(res, 201, { message: 'Condición declarada registrada.' });
}

async function updateConditionStatus({ db, req, res, params }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const body = await readJsonBody(req);
  const status = body.status;
  if (typeof status !== 'string' || !['active', 'resolved', 'unknown'].includes(status)) {
    throw new ApiError(400, 'invalid_condition_status', 'El estado debe ser active, resolved o unknown');
  }
  const { rows } = await db.query(
    'UPDATE health_conditions SET status = $3 WHERE id = $1 AND user_id = $2 RETURNING id, code',
    [params[0], auth.userId, status],
  );
  if (rows.length === 0) throw new ApiError(404, 'condition_not_found', 'No se encontró la condición declarada');
  await recordAudit(db, auth.userId, 'health_condition.status_updated', 'health_condition', params[0], { new_status: status });
  sendJson(res, 200, { message: 'Estado actualizado.' });
}

async function seedDemoWorkspace({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  // Solo sobre un expediente vacío; nunca se combinan ni sobrescriben datos.
  const checks = await Promise.all([
    db.query('SELECT user_id FROM user_profiles WHERE user_id = $1', [auth.userId]),
    db.query('SELECT id FROM observations WHERE user_id = $1', [auth.userId]),
    db.query('SELECT id FROM cardiovascular_events WHERE user_id = $1', [auth.userId]),
    db.query('SELECT id FROM health_conditions WHERE user_id = $1', [auth.userId]),
    db.query('SELECT id FROM risk_calculations WHERE user_id = $1', [auth.userId]),
  ]);
  if (checks.some((result) => result.rows.length > 0)) {
    throw new ApiError(409, 'demo_seed_requires_empty_workspace', 'La carga sintética solo está disponible para un expediente vacío; no se modificaron datos existentes');
  }

  const today = new Date();
  const birthDate = `${today.getFullYear() - 55}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const now = nowISO();
  await db.query(
    'INSERT INTO user_profiles (user_id, date_of_birth, sex_for_reference_model, country_code, smoking_status, has_hypertension_diagnosis, hypertension_type, has_diabetes_diagnosis, has_chronic_kidney_disease, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [auth.userId, birthDate, 'female', 'CO', 'current', true, 'primary', false, false, now],
  );

  // Tres puntos por variable: la gráfica de tendencia es útil y los últimos
  // valores quedan dentro de los límites técnicos del modelo.
  const syntheticSeries = [
    ['systolic_blood_pressure', [[60, '136'], [30, '132'], [7, '128']], 'mmHg'],
    ['total_cholesterol', [[60, '218'], [30, '210'], [7, '202']], 'mg/dL'],
    ['hdl_cholesterol', [[60, '44'], [30, '46'], [7, '49']], 'mg/dL'],
  ];
  let created = 0;
  for (const [code, readings, unit] of syntheticSeries) {
    for (const [daysAgo, value] of readings) {
      await db.query(
        'INSERT INTO observations (id, user_id, code, value, unit, observed_at, source, synthetic_demo, archived_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [randomUUID(), auth.userId, code, value, unit,
          new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString(), 'manual', true, null, now],
      );
      created += 1;
    }
  }
  await db.query(
    'INSERT INTO health_conditions (id, user_id, code, display_name, status, source, onset_date, recorded_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [randomUUID(), auth.userId, 'hypertension', 'Hipertensión arterial primaria (dato sintético)', 'active', 'self_reported', null, now],
  );
  await recordAudit(db, auth.userId, 'demo.synthetic_workspace_seeded', 'demo_workspace', 'CV-ELIGIBLE-01', { observation_count: created, condition_count: 1, profile_age_years: 55 });
  sendJson(res, 201, {
    message: 'Se creó un expediente enteramente sintético. Revise los datos antes de generar una estimación.',
    demo_pack: 'CV-ELIGIBLE-01',
    profile_created: true,
    observations_created: created,
    conditions_created: 1,
    cardiovascular_events_created: 0,
  });
}

async function calculateScore2({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const payload = await readJsonBody(req);

  const requiredFields = ['systolic_bp_mmhg', 'total_cholesterol', 'total_cholesterol_unit',
    'hdl_cholesterol', 'hdl_cholesterol_unit', 'current_statin_use'];
  const allowedFields = new Set([...requiredFields, 'measurement_observation_ids']);
  for (const field of Object.keys(payload)) {
    if (!allowedFields.has(field)) {
      throw new ApiError(422, 'invalid_score2_payload', 'Se requieren presión sistólica, colesterol total y HDL con sus unidades; solo se admite además la referencia opcional a observaciones propias');
    }
  }
  for (const field of requiredFields) {
    if (!(field in payload)) {
      throw new ApiError(422, 'invalid_score2_payload', 'Se requieren presión sistólica, colesterol total y HDL con sus unidades; solo se admite además la referencia opcional a observaciones propias');
    }
  }
  if (typeof payload.current_statin_use !== 'boolean') {
    throw new ApiError(422, 'invalid_score2_statin_status', 'Indique si actualmente utiliza estatinas');
  }

  const measurementFields = {
    systolic_bp_mmhg: ['systolic_blood_pressure', ['mmHg'], 'systolic_bp_mmhg', null],
    total_cholesterol: ['total_cholesterol', ['mg/dL', 'mmol/L'], 'total_cholesterol', 'total_cholesterol_unit'],
    hdl_cholesterol: ['hdl_cholesterol', ['mg/dL', 'mmol/L'], 'hdl_cholesterol', 'hdl_cholesterol_unit'],
  };
  const observationIds = payload.measurement_observation_ids ?? {};
  const calculationValues = { ...payload };
  const measurementSources = {};
  for (const field of Object.keys(measurementFields)) {
    const [expectedCode, acceptedUnits, valueKey, unitKey] = measurementFields[field];
    const observationId = observationIds[field];
    if (observationId === undefined || observationId === null) {
      measurementSources[field] = {
        source_type: 'manual',
        recorded_value: String(payload[field]),
        recorded_unit: unitKey ? payload[unitKey] : 'mmHg',
      };
      continue;
    }
    // Nunca se confía en el valor del cliente cuando la medición declara
    // provenir de una observación: se resuelve desde la base de datos con
    // verificación de propiedad.
    const { rows } = await db.query(
      'SELECT id, code, value, unit, observed_at, source, synthetic_demo FROM observations WHERE id = $1 AND user_id = $2 AND archived_at IS NULL',
      [observationId, auth.userId],
    );
    const observation = rows[0];
    if (!observation || observation.code !== expectedCode || !acceptedUnits.includes(observation.unit)) {
      throw new ApiError(422, 'invalid_score2_observation_source', 'Una observación seleccionada no está disponible para este expediente o no utiliza una unidad admitida');
    }
    calculationValues[valueKey] = Number(observation.value);
    if (unitKey) calculationValues[unitKey] = observation.unit;
    measurementSources[field] = {
      source_type: 'observation',
      observation_id: observation.id,
      observed_at: observation.observed_at,
      recorded_source: observation.source,
      recorded_value: String(observation.value),
      recorded_unit: observation.unit,
      synthetic_demo: observation.synthetic_demo === true,
    };
  }

  // Elegibilidad (puerto de score2Eligibility del modo local).
  const eligibilityError = (code, message) => new ApiError(422, code, message);
  const { rows: profileRows } = await db.query('SELECT * FROM user_profiles WHERE user_id = $1', [auth.userId]);
  const profile = profileRows[0] ?? null;
  if (!profile) throw eligibilityError('score2_profile_required', 'Complete el perfil cardiovascular antes de calcular el riesgo');
  if (profile.country_code !== 'CO') throw eligibilityError('score2_country_not_supported', 'Esta implementación corresponde a la recalibración SCORE2-PURE para Colombia');
  if (!profile.date_of_birth) throw eligibilityError('score2_birth_date_required', 'Registre la fecha de nacimiento');
  const age = calculateAge(profile.date_of_birth);
  if (age < 40 || age > 69) throw eligibilityError('score2_age_outside_range', 'SCORE2-PURE está delimitado a personas de 40 a 69 años');
  if (profile.sex_for_reference_model !== 'female' && profile.sex_for_reference_model !== 'male') {
    throw eligibilityError('score2_sex_required', 'Seleccione sexo femenino o masculino para la referencia del modelo');
  }
  // Cualquier tipo de hipertensión declarada (primaria, secundaria o en estudio)
  // permite calcular: la estimación usa los factores registrados y la interfaz
  // añade las advertencias correspondientes al tipo declarado.
  if (profile.has_hypertension_diagnosis !== true) {
    throw eligibilityError('score2_hypertension_required', 'Se requiere diagnóstico declarado de hipertensión arterial (primaria, secundaria o en estudio) para usar este modelo');
  }
  if (profile.has_diabetes_diagnosis !== false) {
    throw eligibilityError('score2_diabetes_not_supported', 'SCORE2 no debe aplicarse a personas con diabetes; confirme que no existe este diagnóstico');
  }
  if (!['never', 'former', 'current'].includes(profile.smoking_status)) {
    throw eligibilityError('score2_smoking_status_required', 'Registre el estado de tabaquismo');
  }
  const { rows: priorEventRows } = await db.query('SELECT id FROM cardiovascular_events WHERE user_id = $1', [auth.userId]);
  const { rows: conditionRows } = await db.query('SELECT code FROM health_conditions WHERE user_id = $1', [auth.userId]);
  const codes = conditionRows.map((row) => row.code);
  // La diabetes declarada como condición sigue excluida: SCORE2 no es el modelo
  // de riesgo para personas con diabetes.
  const diabetesConditions = new Set(['diabetes_type_1', 'diabetes_type_2']);
  if (codes.some((code) => diabetesConditions.has(code))) {
    throw eligibilityError('score2_diabetes_not_supported', 'SCORE2 no debe aplicarse a personas con diabetes; confirme que no existe este diagnóstico');
  }
  // Antecedentes cardiovasculares (incluido «other») y enfermedad coronaria o
  // arterial periférica declarada activan el contexto de prevención secundaria:
  // el cálculo se permite, se guarda con ese contexto y la interfaz explica que
  // las guías clasifican la ECV establecida como riesgo muy alto por definición.
  const establishedCvd = priorEventRows.length > 0
    || codes.some((code) => code === 'coronary_artery_disease' || code === 'peripheral_arterial_disease');
  const ckdCondition = codes.some((code) => code === 'chronic_kidney_disease');
  const ckdDeclared = (profile.has_chronic_kidney_disease === true || ckdCondition) ? true : profile.has_chronic_kidney_disease;

  let result;
  try {
    result = calculateScore2Pure({
      age,
      sex: profile.sex_for_reference_model,
      current_smoker: profile.smoking_status === 'current',
      systolic_bp_mmhg: calculationValues.systolic_bp_mmhg,
      total_cholesterol: calculationValues.total_cholesterol,
      total_cholesterol_unit: calculationValues.total_cholesterol_unit,
      hdl_cholesterol: calculationValues.hdl_cholesterol,
      hdl_cholesterol_unit: calculationValues.hdl_cholesterol_unit,
    });
  } catch (error) {
    if (error instanceof Score2ValidationError) {
      throw new ApiError(422, 'invalid_score2_input', error.message);
    }
    throw error;
  }

  const round4 = (value) => Math.round(value * 10000) / 10000;
  const inputSnapshot = {
    age_years: result.age,
    sex_for_reference_model: result.sex,
    smoking_status: profile.smoking_status,
    systolic_bp_mmhg: result.systolic_bp_mmhg,
    total_cholesterol_mmol_l: result.total_cholesterol_mmol_l,
    hdl_cholesterol_mmol_l: result.hdl_cholesterol_mmol_l,
    uncalibrated_score2_percent: round4(result.uncalibrated_probability * 100),
    high_risk_region_score2_percent: round4(result.high_risk_region_probability * 100),
    colombia_correction_factor: result.correction_factor,
    hypertension_declared: true,
    hypertension_type: profile.hypertension_type,
    prevention_context: establishedCvd ? 'secondary' : 'primary',
    diabetes_declared: false,
    chronic_kidney_disease_declared: ckdDeclared,
    current_statin_use: payload.current_statin_use,
    country_code: 'CO',
    measurement_sources: measurementSources,
  };
  const id = randomUUID();
  const computedAt = nowISO();
  await db.query(
    'INSERT INTO risk_calculations (id, user_id, model_code, model_version, risk_percent, horizon_years, input_snapshot, computed_at) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)',
    [id, auth.userId, SCORE2_MODEL_CODE, SCORE2_MODEL_VERSION, round4(result.risk_percent), 10, JSON.stringify(inputSnapshot), computedAt],
  );
  await recordAudit(db, auth.userId, 'risk.score2_pure.calculated', 'risk_calculation', id, { model_code: SCORE2_MODEL_CODE, model_version: SCORE2_MODEL_VERSION });
  sendJson(res, 201, {
    calculation: {
      id,
      model_code: SCORE2_MODEL_CODE,
      model_version: SCORE2_MODEL_VERSION,
      risk_percent: round4(result.risk_percent),
      horizon_years: 10,
      computed_at: computedAt,
      inputs: inputSnapshot,
    },
  });
}

async function riskHistory({ db, req, res }) {
  const auth = await authenticate(db, req);
  await requireHealthConsent(db, auth.userId);
  const { rows } = await db.query(
    'SELECT * FROM risk_calculations WHERE user_id = $1 ORDER BY computed_at DESC LIMIT 50',
    [auth.userId],
  );
  sendJson(res, 200, { items: rows.map(riskCalculationJson) });
}

/**
 * Vaciar el expediente conservando la cuenta y el historial de consentimientos.
 *
 * Elimina en una sola transacción el perfil, las observaciones (incluidas las
 * archivadas), las condiciones, los antecedentes y las estimaciones guardadas.
 * La cuenta, las sesiones y los consentimientos quedan intactos, y la
 * auditoría registra la acción con el recuento eliminado (sin copiar valores
 * clínicos). Tras el vaciado, el expediente vuelve a estar en su estado
 * inicial: la carga guiada sintética vuelve a estar disponible.
 */
async function clearExpediente({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await requireHealthConsent(db, auth.userId);
  const cleared = await db.withTransaction(async (tx) => {
    // El recuento se toma antes de borrar: respalda el mensaje de la interfaz
    // y el registro de auditoría con un único pase por tabla.
    const counts = {};
    for (const [key, table] of [
      ['observations', 'observations'],
      ['health_conditions', 'health_conditions'],
      ['cardiovascular_events', 'cardiovascular_events'],
      ['risk_calculations', 'risk_calculations'],
    ]) {
      const { rows } = await tx.query(`SELECT count(*) AS n FROM ${table} WHERE user_id = $1`, [auth.userId]);
      counts[key] = Number(rows[0].n);
    }
    const { rows: profileRows } = await tx.query('SELECT user_id FROM user_profiles WHERE user_id = $1', [auth.userId]);
    counts.profile = profileRows.length;
    await tx.query('DELETE FROM observations WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM health_conditions WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM cardiovascular_events WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM risk_calculations WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM user_profiles WHERE user_id = $1', [auth.userId]);
    return counts;
  });
  await recordAudit(db, auth.userId, 'expediente.cleared', 'expediente', auth.userId, cleared);
  sendJson(res, 200, {
    message: 'El expediente quedó vacío. La cuenta y el consentimiento se conservan; puedes volver a cargar datos o el expediente sintético.',
    cleared,
  });
}

async function deleteAccount({ db, req, res }) {
  const auth = await authenticate(db, req, { csrf: true });
  await db.withTransaction(async (tx) => {
    // Derecho de supresión: elimina la cuenta y todo el expediente.
    await tx.query('DELETE FROM auth_sessions WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM action_tokens WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM consent_events WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM observations WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM health_conditions WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM cardiovascular_events WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM risk_calculations WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM audit_events WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM user_profiles WHERE user_id = $1', [auth.userId]);
    await tx.query('DELETE FROM users WHERE id = $1', [auth.userId]);
  });
  res.setHeader('Set-Cookie', clearedSessionCookies());
  sendJson(res, 200, { message: 'La cuenta y todos los datos asociados fueron eliminados del servidor.' });
}

// ─── Enrutado ───────────────────────────────────────────────────────────

const ROUTES = [
  ['GET', /^\/api\/config\/?$/, getConfig],
  ['GET', /^\/api\/v1\/auth\/privacy-notice\/?$/, getAccountPrivacyNotice],
  ['GET', /^\/api\/v1\/notices\/health-data\/?$/, getHealthDataNotice],
  ['POST', /^\/api\/v1\/auth\/register\/?$/, register],
  ['POST', /^\/api\/v1\/auth\/resend-verification\/?$/, resendVerification],
  ['POST', /^\/api\/v1\/auth\/verify-email\/?$/, verifyEmail],
  ['POST', /^\/api\/v1\/auth\/login\/?$/, login],
  ['POST', /^\/api\/v1\/auth\/refresh\/?$/, refresh],
  ['POST', /^\/api\/v1\/auth\/logout\/?$/, logout],
  ['POST', /^\/api\/v1\/auth\/request-password-reset\/?$/, requestPasswordReset],
  ['POST', /^\/api\/v1\/auth\/reset-password\/?$/, resetPassword],
  ['GET', /^\/api\/v1\/me\/?$/, me],
  ['GET', /^\/api\/v1\/me\/consents\/?$/, listConsents],
  ['POST', /^\/api\/v1\/me\/consents\/?$/, recordConsent],
  ['GET', /^\/api\/v1\/me\/profile\/?$/, getProfile],
  ['PUT', /^\/api\/v1\/me\/profile\/?$/, saveProfile],
  ['GET', /^\/api\/v1\/me\/observations\/?$/, listObservations],
  ['POST', /^\/api\/v1\/me\/observations\/?$/, addObservation],
  ['DELETE', /^\/api\/v1\/me\/observations\/([^/]+)\/?$/, archiveObservation],
  ['GET', /^\/api\/v1\/me\/events\/?$/, listEvents],
  ['POST', /^\/api\/v1\/me\/events\/?$/, addEvent],
  ['GET', /^\/api\/v1\/me\/conditions\/?$/, listConditions],
  ['POST', /^\/api\/v1\/me\/conditions\/?$/, addCondition],
  ['PATCH', /^\/api\/v1\/me\/conditions\/([^/]+)\/?$/, updateConditionStatus],
  ['DELETE', /^\/api\/v1\/me\/expediente\/?$/, clearExpediente],
  ['POST', /^\/api\/v1\/me\/demo-data\/seed\/?$/, seedDemoWorkspace],
  ['POST', /^\/api\/v1\/me\/risk-calculations\/?$/, calculateScore2],
  ['GET', /^\/api\/v1\/me\/risk-calculations\/?$/, riskHistory],
  ['DELETE', /^\/api\/v1\/me\/account\/?$/, deleteAccount],
];

/**
 * Fábrica del manejador de solicitudes. `pool` es un pool de node-postgres
 * (Producción: Neon u otro PostgreSQL administrado) o un adaptador compatible
 * (pruebas: pg-mem).
 */
export function createRequestHandler({ pool, publicBaseUrl }) {
  const db = createDb(pool);
  return async function handle(req, res) {
    let url;
    try {
      url = new URL(req.url || '/api/', publicBaseUrl || 'https://psiquikam-risk.vercel.app');
    } catch {
      sendError(res, 400, 'invalid_url', 'La solicitud no es válida');
      return;
    }
    try {
      await db.ensureSchema();
      const pathname = url.pathname;
      const method = String(req.method || 'GET').toUpperCase();
      for (const [routeMethod, pattern, handler] of ROUTES) {
        if (routeMethod !== method) continue;
        const match = pathname.match(pattern);
        if (!match) continue;
        await handler({ db, req, res, params: match.slice(1), url });
        return;
      }
      sendError(res, 404, 'not_found', 'Recurso no encontrado');
    } catch (error) {
      if (error instanceof ApiError) {
        sendError(res, error.status, error.code, error.message);
        return;
      }
      if (error instanceof DomainError) {
        sendError(res, 400, error.code, error.message);
        return;
      }
      if (error instanceof AuthError) {
        sendError(res, 400, error.code, error.message);
        return;
      }
      console.error('psiquikam-api error:', error);
      sendError(res, 500, 'internal_error', 'No fue posible completar la solicitud');
    }
  };
}
