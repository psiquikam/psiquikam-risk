/**
 * Pruebas E2E de la API serverless del modo servidor (versión alterna).
 *
 * Se ejecuta sin red ni PostgreSQL instalado: la base de datos es pg-mem
 * (motor PostgreSQL en memoria) y las solicitudes se simulan contra el router
 * real (server/router.js), el mismo código que despliega Vercel.
 *
 * Cubre:
 * 1. Validación dorada del puerto JavaScript de SCORE2 (8 casos numéricos con
 *    6 comprobaciones cada uno + 6 casos de error con mensaje exacto) contra
 *    scripts/domain-validation/score2_cases.json.
 * 2. El flujo completo por API: registro → login → consentimiento → perfil →
 *    observaciones → condiciones → cálculo SCORE2 dorado → historial →
 *    antecedentes y exclusiones → datos sintéticos → aislamiento entre
 *    cuentas → restablecimiento de contraseña (revoca sesiones) →
 *    retiro de consentimiento → vaciado del expediente conservando la
 *    cuenta y el consentimiento (y recarga sintética posterior) →
 *    eliminación completa de la cuenta.
 * 3. Seguridad: CSRF obligatorio en mutaciones, contraseñas con scrypt,
 *    tokens opacos guardados como SHA-256, sesiones revocables.
 *
 * Uso: node server/test/e2e.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pgMem from 'pg-mem';
import { createRequestHandler } from '../router.js';
import { calculateScore2Pure, Score2ValidationError } from '../lib/score2.js';

// ─── Utilidades de simulación HTTP ──────────────────────────────────────

function mockReq(method, path, { body, token, csrf, cookieHeader } = {}) {
  const headers = { host: 'psiquikam-risk-test.example' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (csrf) headers['x-csrf-token'] = csrf;
  if (cookieHeader) headers.cookie = cookieHeader;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return {
    method,
    url: path,
    headers,
    body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    getHeader(name) { return this.headers[String(name).toLowerCase()]; },
    end(payload) {
      this.headersSent = true;
      if (payload !== undefined) this.body = String(payload);
    },
  };
  return res;
}

function parseSetCookie(res) {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : (raw ? [raw] : []);
  const cookies = {};
  for (const item of list) {
    const pair = item.split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) cookies[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  return cookies;
}

function cookieHeader(cookies) {
  return Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
}

// ─── Preparación de la base en memoria ─────────────────────────────────

const memDb = pgMem.newDb();
const pgAdapter = memDb.adapters.createPg();
const pool = new pgAdapter.Pool();
const handler = createRequestHandler({ pool, publicBaseUrl: 'https://psiquikam-risk-test.example' });

let passed = 0;
async function call(method, path, opts = {}) {
  const res = mockRes();
  await handler(mockReq(method, path, opts), res);
  let json = null;
  if (res.body) { try { json = JSON.parse(res.body); } catch { json = null; } }
  return { status: res.statusCode, json, cookies: parseSetCookie(res), res };
}

function ok(label) { passed += 1; console.log(`  ok ${passed} — ${label}`); }

async function expectStatus(result, status, label) {
  assert.equal(result.status, status, `${label}: se esperaba ${status}, llegó ${result.status} ${JSON.stringify(result.json)}`);
  ok(label);
  return result.json;
}

// ─── Parte 1: validación dorada del puerto SCORE2 ───────────────────────

console.log('Parte 1 — Puerto SCORE2 contra casos dorados');
const casesPath = new URL('../../../scripts/domain-validation/score2_cases.json', import.meta.url);
const golden = JSON.parse(readFileSync(casesPath, 'utf8'));
for (const row of golden.score2) {
  const result = calculateScore2Pure({
    age: row.input.age,
    sex: row.input.sex,
    current_smoker: row.input.current_smoker,
    systolic_bp_mmhg: row.input.systolic_bp_mmhg,
    total_cholesterol: row.input.total_cholesterol,
    total_cholesterol_unit: row.input.total_cholesterol_unit,
    hdl_cholesterol: row.input.hdl_cholesterol,
    hdl_cholesterol_unit: row.input.hdl_cholesterol_unit,
  });
  const label = `SCORE2 ${row.input.sex}/${row.input.age}a`;
  assert.ok(Math.abs(result.risk_percent - row.expected.risk_percent) < 1e-9, `${label} riesgo`);
  assert.ok(Math.abs(result.uncalibrated_probability * 100 - row.expected.uncalibrated_percent) < 1e-9, `${label} sin calibrar`);
  assert.ok(Math.abs(result.high_risk_region_probability * 100 - row.expected.high_risk_percent) < 1e-9, `${label} región alto riesgo`);
  assert.ok(result.correction_factor === row.expected.correction_factor, `${label} factor Colombia`);
  assert.ok(Math.abs(result.total_cholesterol_mmol_l - row.expected.total_cholesterol_mmol_l) < 1e-9, `${label} colesterol total mmol/L`);
  assert.ok(Math.abs(result.hdl_cholesterol_mmol_l - row.expected.hdl_cholesterol_mmol_l) < 1e-9, `${label} HDL mmol/L`);
  ok(`${label} (6 comprobaciones)`);
}
let errorCases = 0;
for (const row of golden.score2_errors) {
  let threw = null;
  try {
    calculateScore2Pure({
      age: row.input.age,
      sex: row.input.sex,
      current_smoker: row.input.current_smoker,
      systolic_bp_mmhg: row.input.systolic_bp_mmhg,
      total_cholesterol: row.input.total_cholesterol,
      total_cholesterol_unit: row.input.total_cholesterol_unit,
      hdl_cholesterol: row.input.hdl_cholesterol,
      hdl_cholesterol_unit: row.input.hdl_cholesterol_unit,
    });
  } catch (error) { threw = error; }
  assert.ok(threw instanceof Score2ValidationError, `error esperado en caso ${JSON.stringify(row.input.age)}: ${threw}`);
  assert.equal(threw.message, row.message, `mensaje exacto del error SCORE2: ${threw?.message}`);
  errorCases += 1;
}
ok(`SCORE2 casos de error con mensaje exacto (${errorCases})`);

// ─── Parte 2: flujo E2E por la API ──────────────────────────────────────

console.log('Parte 2 — Flujo E2E de la API (pg-mem)');

// Configuración y avisos públicos
{
  const config = await expectStatus(await call('GET', '/api/config'), 200, 'GET /api/config informa modo servidor');
  assert.equal(config.mode, 'server');
  const notice = await expectStatus(await call('GET', '/api/v1/auth/privacy-notice'), 200, 'aviso de cuenta público');
  assert.equal(notice.version, 'SERVER-ACCOUNT-1.0.0');
  assert.match(notice.sha256, /^[0-9a-f]{64}$/);
  assert.equal(notice.approved_for_production, true);
  const health = await expectStatus(await call('GET', '/api/v1/notices/health-data'), 200, 'aviso de salud público');
  assert.equal(health.version, 'SERVER-HEALTH-1.0.0');
}

// Registro y validaciones
await expectStatus(await call('POST', '/api/v1/auth/register', { body: { email: 'ana@ejemplo.co', password: 'contrasena-larga-12', adult_attested: true, account_notice_accepted: false } }), 400, 'registro sin aceptar el aviso → rechazado');
await expectStatus(await call('POST', '/api/v1/auth/register', { body: { email: 'ana@ejemplo.co', password: 'corta', adult_attested: true, account_notice_accepted: true } }), 400, 'contraseña corta → rechazada');
await expectStatus(await call('POST', '/api/v1/auth/register', { body: { email: 'ana@ejemplo.co', password: 'contrasena-larga-12', adult_attested: false, account_notice_accepted: true } }), 400, 'sin declaración de mayoría de edad → rechazado');
await expectStatus(await call('POST', '/api/v1/auth/register', { body: { email: 'ana@ejemplo.co', password: 'contrasena-larga-12', adult_attested: true, account_notice_accepted: true } }), 201, 'registro válido de Ana');
await expectStatus(await call('POST', '/api/v1/auth/register', { body: { email: 'ana@ejemplo.co', password: 'otra-contrasena-larga', adult_attested: true, account_notice_accepted: true } }), 409, 'correo duplicado → 409');

// Login
async function loginAs(label, email, password) {
  const res = await call('POST', '/api/v1/auth/login', { body: { email, password } });
  assert.equal(res.status, 200, `${label}: ${res.status} ${JSON.stringify(res.json)}`);
  assert.match(res.json.access_token, /^[0-9a-f]{64}$/);
  assert.ok(res.cookies.refresh_token && res.cookies.csrf_token, `${label}: cookies de sesión y CSRF`);
  ok(label);
  return { token: res.json.access_token, csrf: res.cookies.csrf_token, cookies: res.cookies };
}
await expectStatus(await call('POST', '/api/v1/auth/login', { body: { email: 'ana@ejemplo.co', password: 'incorrecta-total-12' } }), 401, 'login con contraseña errónea → 401');
const anaSession = await loginAs('login de Ana', 'ana@ejemplo.co', 'contrasena-larga-12');
const anaToken = anaSession.token;
const anaCsrf = anaSession.csrf;

// Autenticación y CSRF
await expectStatus(await call('GET', '/api/v1/me'), 401, 'GET /me sin token → 401');
const anaMe = await expectStatus(await call('GET', '/api/v1/me', { token: anaToken }), 200, 'GET /me con token');
assert.equal(anaMe.user.email, 'ana@ejemplo.co');
await expectStatus(await call('GET', '/api/v1/me/observations', { token: anaToken }), 403, 'expediente sin consentimiento → 403');
await expectStatus(await call('POST', '/api/v1/me/consents', { token: anaToken, body: { action: 'granted', purposes: ['personal_health_record'], explicit: true } }), 403, 'mutación sin cabecera CSRF → 403');

// Consentimiento
await expectStatus(await call('POST', '/api/v1/me/consents', { token: anaToken, csrf: anaCsrf, body: { action: 'granted', purposes: ['personal_health_record'], explicit: true } }), 201, 'consentimiento otorgado');
const anaConsents = await expectStatus(await call('GET', '/api/v1/me/consents', { token: anaToken }), 200, 'estado del consentimiento');
assert.equal(anaConsents.active, true);
assert.equal(anaConsents.notice.version, 'SERVER-HEALTH-1.0.0');
assert.equal(anaConsents.items[0].action, 'granted');

// Perfil (55 años, mujer, fumadora, HTA primaria, sin diabetes)
function isoYearsAgo(years) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  d.setMonth(d.getMonth() - 1); // Un mes antes: el cumpleaños ya pasó → edad exacta.
  return d.toISOString().slice(0, 10);
}
const anaProfile = {
  date_of_birth: isoYearsAgo(55),
  sex_for_reference_model: 'female',
  country_code: 'CO',
  smoking_status: 'current',
  has_hypertension_diagnosis: true,
  hypertension_type: 'primary',
  has_diabetes_diagnosis: false,
  has_chronic_kidney_disease: false,
};
await expectStatus(await call('PUT', '/api/v1/me/profile', { token: anaToken, csrf: anaCsrf, body: { country_code: 'co' } }), 400, 'perfil con país inválido → 400');
const profileSaved = await expectStatus(await call('PUT', '/api/v1/me/profile', { token: anaToken, csrf: anaCsrf, body: anaProfile }), 200, 'perfil de Ana guardado');
assert.equal(profileSaved.profile.care_route, 'primary_prevention_tracking');
const profileRead = await expectStatus(await call('GET', '/api/v1/me/profile', { token: anaToken }), 200, 'lectura del perfil');
assert.equal(profileRead.exists, true);
assert.equal(profileRead.profile.date_of_birth, anaProfile.date_of_birth);

// Observaciones
await expectStatus(await call('POST', '/api/v1/me/observations', { token: anaToken, csrf: anaCsrf, body: { code: 'colesterol_raro', value: 100, unit: 'mg/dL', observed_at: '2026-12-01T10:00:00.000Z', source: 'manual' } }), 400, 'código de observación inválido → 400');
await expectStatus(await call('POST', '/api/v1/me/observations', { token: anaToken, csrf: anaCsrf, body: { code: 'systolic_blood_pressure', value: 120, unit: 'kPa', observed_at: '2026-12-01T10:00:00.000Z', source: 'manual' } }), 400, 'unidad no admitida → 400');
await expectStatus(await call('POST', '/api/v1/me/observations', { token: anaToken, csrf: anaCsrf, body: { code: 'systolic_blood_pressure', value: 120, unit: 'mmHg', observed_at: '2027-01-01T10:00:00.000Z', source: 'manual' } }), 400, 'observación futura → 400');
await expectStatus(await call('POST', '/api/v1/me/observations', { token: anaToken, csrf: anaCsrf, body: { code: 'systolic_blood_pressure', value: 136, unit: 'mmHg', observed_at: '2026-12-01T10:00:00.000Z', source: 'manual' } }), 201, 'observación de presión registrada');
const anaObs = await expectStatus(await call('GET', '/api/v1/me/observations', { token: anaToken }), 200, 'listado de observaciones de Ana');
assert.equal(anaObs.items.length, 1);
assert.equal(anaObs.items[0].code, 'systolic_blood_pressure');
assert.equal(anaObs.items[0].value, '136');
assert.equal(anaObs.items[0].synthetic_demo, false);
const anaSbpObservationId = anaObs.items[0].id;

// Condiciones
await expectStatus(await call('POST', '/api/v1/me/conditions', { token: anaToken, csrf: anaCsrf, body: { code: 'hipertension_inexistente', display_name: 'X', status: 'active', source: 'self_reported' } }), 400, 'código de condición inválido → 400');
await expectStatus(await call('POST', '/api/v1/me/conditions', { token: anaToken, csrf: anaCsrf, body: { code: 'hypertension', display_name: 'Hipertensión arterial primaria', status: 'active', source: 'self_reported' } }), 201, 'condición de hipertensión registrada');
const anaConditions = await expectStatus(await call('GET', '/api/v1/me/conditions', { token: anaToken }), 200, 'listado de condiciones');
assert.equal(anaConditions.items.length, 1);
const anaConditionId = anaConditions.items[0].id;
await expectStatus(await call('PATCH', `/api/v1/me/conditions/${anaConditionId}`, { token: anaToken, csrf: anaCsrf, body: { status: 'resolved' } }), 200, 'estado de condición actualizado');
await expectStatus(await call('PATCH', '/api/v1/me/conditions/no-existe', { token: anaToken, csrf: anaCsrf, body: { status: 'resolved' } }), 404, 'condición ajena o inexistente → 404');
// Se vuelve a activar para mantener coherencia con el expediente.
await call('PATCH', `/api/v1/me/conditions/${anaConditionId}`, { token: anaToken, csrf: anaCsrf, body: { status: 'active' } });

// Cálculo SCORE2 dorado (caso 0: mujer 55 años, fumadora, PAS 136, total 218 mg/dL, HDL 44 mg/dL)
const goldenCase = golden.score2[0];
const anaCalc = await expectStatus(await call('POST', '/api/v1/me/risk-calculations', { token: anaToken, csrf: anaCsrf, body: {
  systolic_bp_mmhg: goldenCase.input.systolic_bp_mmhg,
  total_cholesterol: goldenCase.input.total_cholesterol,
  total_cholesterol_unit: goldenCase.input.total_cholesterol_unit,
  hdl_cholesterol: goldenCase.input.hdl_cholesterol,
  hdl_cholesterol_unit: goldenCase.input.hdl_cholesterol_unit,
  current_statin_use: false,
} }), 201, 'cálculo SCORE2 por API');
assert.ok(Math.abs(anaCalc.calculation.risk_percent - goldenCase.expected.risk_percent) < 0.0001, `riesgo dorado por API: ${anaCalc.calculation.risk_percent} vs ${goldenCase.expected.risk_percent}`);
assert.equal(anaCalc.calculation.model_code, 'SCORE2-PURE-CO');
assert.equal(anaCalc.calculation.inputs.measurement_sources.systolic_bp_mmhg.source_type, 'manual');
assert.equal(anaCalc.calculation.inputs.smoking_status, 'current');
assert.equal(anaCalc.calculation.inputs.prevention_context, 'primary');
ok('valor dorado del cálculo por API coincide');

// Errores de dominio SCORE2 por API: casos con edad dentro del rango (la edad
// del cálculo proviene del perfil, 55 años); los de edad ya se validaron en la parte 1.
const apiErrorCases = golden.score2_errors.filter((row) => row.input.age >= 40 && row.input.age <= 69);
assert.equal(apiErrorCases.length, 4, 'casos de error de campos aplicables por API');
for (const row of apiErrorCases) {
  const result = await call('POST', '/api/v1/me/risk-calculations', { token: anaToken, csrf: anaCsrf, body: {
    systolic_bp_mmhg: row.input.systolic_bp_mmhg,
    total_cholesterol: row.input.total_cholesterol,
    total_cholesterol_unit: row.input.total_cholesterol_unit,
    hdl_cholesterol: row.input.hdl_cholesterol,
    hdl_cholesterol_unit: row.input.hdl_cholesterol_unit,
    current_statin_use: false,
  } });
  assert.equal(result.status, 422, `caso de error SCORE2 por API (${row.input.age}a): ${result.json?.error?.message}`);
  assert.equal(result.json.error.message, row.message, 'mensaje de error SCORE2 exacto');
  ok(`error SCORE2 por API: ${row.message.slice(0, 48)}…`);
}

// Resolución desde observación almacenada (nunca se confía en el valor del cliente)
const obsSourceCalc = await expectStatus(await call('POST', '/api/v1/me/risk-calculations', { token: anaToken, csrf: anaCsrf, body: {
  systolic_bp_mmhg: 999, // Se ignora: la medición declara provenir de la observación.
  total_cholesterol: goldenCase.input.total_cholesterol,
  total_cholesterol_unit: goldenCase.input.total_cholesterol_unit,
  hdl_cholesterol: goldenCase.input.hdl_cholesterol,
  hdl_cholesterol_unit: goldenCase.input.hdl_cholesterol_unit,
  current_statin_use: false,
  measurement_observation_ids: { systolic_bp_mmhg: anaSbpObservationId },
} }), 201, 'cálculo con fuente de observación');
const sbpSource = obsSourceCalc.calculation.inputs.measurement_sources.systolic_bp_mmhg;
assert.equal(sbpSource.source_type, 'observation');
assert.equal(sbpSource.observation_id, anaSbpObservationId);
assert.equal(sbpSource.recorded_value, '136');
assert.equal(obsSourceCalc.calculation.inputs.systolic_bp_mmhg, goldenCase.input.systolic_bp_mmhg);
assert.ok(Math.abs(obsSourceCalc.calculation.risk_percent - goldenCase.expected.risk_percent) < 0.0001, 'el valor se resolvió desde la observación');
ok('el servidor resolvió la medición desde la observación (no desde el cliente)');
await expectStatus(await call('POST', '/api/v1/me/risk-calculations', { token: anaToken, csrf: anaCsrf, body: {
  systolic_bp_mmhg: 120, total_cholesterol: 200, total_cholesterol_unit: 'mg/dL',
  hdl_cholesterol: 50, hdl_cholesterol_unit: 'mg/dL', current_statin_use: false,
  measurement_observation_ids: { systolic_bp_mmhg: 'id-ajeno-inexistente' },
} }), 422, 'observación inexistente o ajena → 422');

// Historial
const anaHistory = await expectStatus(await call('GET', '/api/v1/me/risk-calculations', { token: anaToken }), 200, 'historial de cálculos');
assert.equal(anaHistory.items.length, 2);
assert.ok(anaHistory.items.every((item) => item.model_code === 'SCORE2-PURE-CO'));

// Antecedente cardiovascular: ya no bloquea el cálculo; se permite y se guarda
// con contexto de prevención secundaria, que la interfaz explica (ESC 2021).
await expectStatus(await call('POST', '/api/v1/me/events', { token: anaToken, csrf: anaCsrf, body: { event_type: 'evento_inexistente', event_date: '2020-01-01' } }), 400, 'tipo de antecedente inválido → 400');
await expectStatus(await call('POST', '/api/v1/me/events', { token: anaToken, csrf: anaCsrf, body: { event_type: 'myocardial_infarction', event_date: '2020-01-01' } }), 201, 'antecedente registrado');
const anaEvents = await expectStatus(await call('GET', '/api/v1/me/events', { token: anaToken }), 200, 'listado de antecedentes');
assert.equal(anaEvents.items.length, 1);
assert.equal(anaEvents.care_route, 'cardiovascular_history_review');
const secondaryCalc = await expectStatus(await call('POST', '/api/v1/me/risk-calculations', { token: anaToken, csrf: anaCsrf, body: {
  systolic_bp_mmhg: 130, total_cholesterol: 200, total_cholesterol_unit: 'mg/dL',
  hdl_cholesterol: 50, hdl_cholesterol_unit: 'mg/dL', current_statin_use: false,
} }), 201, 'cálculo con antecedente permitido (prevención secundaria)');
assert.equal(secondaryCalc.calculation.inputs.prevention_context, 'secondary');
ok('antecedente cardiovascular → prevention_context «secondary»; ya no bloquea');

// Carga sintética: solo en expediente vacío
await expectStatus(await call('POST', '/api/v1/me/demo-data/seed', { token: anaToken, csrf: anaCsrf, body: {} }), 409, 'carga sintética sobre expediente con datos → 409');

// Segunda cuenta: aislamiento y datos sintéticos
await expectStatus(await call('POST', '/api/v1/auth/register', { body: { email: 'bruno@ejemplo.co', password: 'otra-clave-segura-12', adult_attested: true, account_notice_accepted: true } }), 201, 'registro válido de Bruno');
const brunoSession = await loginAs('login de Bruno', 'bruno@ejemplo.co', 'otra-clave-segura-12');
const brunoToken = brunoSession.token;
const brunoCsrf = brunoSession.csrf;
await expectStatus(await call('POST', '/api/v1/me/consents', { token: brunoToken, csrf: brunoCsrf, body: { action: 'granted', purposes: ['personal_health_record'], explicit: true } }), 201, 'consentimiento de Bruno');
const brunoSeed = await expectStatus(await call('POST', '/api/v1/me/demo-data/seed', { token: brunoToken, csrf: brunoCsrf, body: {} }), 201, 'carga sintética para Bruno');
assert.equal(brunoSeed.demo_pack, 'CV-ELIGIBLE-01');
assert.equal(brunoSeed.observations_created, 9);
assert.equal(brunoSeed.conditions_created, 1);
const brunoObs = await expectStatus(await call('GET', '/api/v1/me/observations', { token: brunoToken }), 200, 'observaciones sintéticas de Bruno');
assert.equal(brunoObs.items.length, 9);
assert.ok(brunoObs.items.every((item) => item.synthetic_demo === true));
// Aislamiento: Bruno no ve ni archiva los datos de Ana.
assert.ok(!brunoObs.items.some((item) => item.id === anaSbpObservationId), 'aislamiento: Bruno no ve observaciones de Ana');
await expectStatus(await call('DELETE', `/api/v1/me/observations/${anaSbpObservationId}`, { token: brunoToken, csrf: brunoCsrf }), 404, 'Bruno no puede archivar una observación de Ana');
const brunoHistory = await expectStatus(await call('GET', '/api/v1/me/risk-calculations', { token: brunoToken }), 200, 'historial de Bruno vacío e aislado');
assert.equal(brunoHistory.items.length, 0);

// Cálculo con las observaciones sintéticas de Bruno (últimos valores)
const brunoLatest = (code) => brunoObs.items.find((item) => item.code === code);
const brunoCalc = await expectStatus(await call('POST', '/api/v1/me/risk-calculations', { token: brunoToken, csrf: brunoCsrf, body: {
  systolic_bp_mmhg: 0, total_cholesterol: 0, total_cholesterol_unit: 'mg/dL', hdl_cholesterol: 0, hdl_cholesterol_unit: 'mg/dL',
  current_statin_use: false,
  measurement_observation_ids: {
    systolic_bp_mmhg: brunoLatest('systolic_blood_pressure').id,
    total_cholesterol: brunoLatest('total_cholesterol').id,
    hdl_cholesterol: brunoLatest('hdl_cholesterol').id,
  },
} }), 201, 'cálculo de Bruno con tres fuentes de observación');
assert.equal(brunoCalc.calculation.inputs.measurement_sources.total_cholesterol.synthetic_demo, true);
assert.equal(brunoCalc.calculation.inputs.systolic_bp_mmhg, 128);
assert.equal(brunoCalc.calculation.inputs.total_cholesterol_mmol_l > 0, true);
assert.equal(brunoCalc.calculation.inputs.prevention_context, 'primary');
ok('mediciones sintéticas resueltas desde la base de datos');

// Restablecimiento de contraseña: enlace de un solo uso y revocación de sesiones
const resetUnknown = await expectStatus(await call('POST', '/api/v1/auth/request-password-reset', { body: { email: 'nadie@ejemplo.co' } }), 200, 'restablecimiento de correo inexistente no revela la cuenta');
assert.equal(resetUnknown.reset_url, undefined);
const anaReset = await expectStatus(await call('POST', '/api/v1/auth/request-password-reset', { body: { email: 'ana@ejemplo.co' } }), 200, 'solicitud de restablecimiento de Ana');
assert.ok(anaReset.reset_url.startsWith('https://psiquikam-risk-test.example/reset-password#token='), 'URL de restablecimiento con origen del despliegue');
const resetToken = anaReset.reset_url.split('#token=')[1];
await expectStatus(await call('POST', '/api/v1/auth/reset-password', { body: { token: 'token-falsificado', new_password: 'nueva-clave-segura-12' } }), 400, 'token falsificado → rechazado');
await expectStatus(await call('POST', '/api/v1/auth/reset-password', { body: { token: resetToken, new_password: 'nueva-clave-segura-12' } }), 200, 'contraseña restablecida');
await expectStatus(await call('GET', '/api/v1/me', { token: anaToken }), 401, 'la sesión antigua quedó revocada tras el restablecimiento');
await expectStatus(await call('POST', '/api/v1/auth/login', { body: { email: 'ana@ejemplo.co', password: 'contrasena-larga-12' } }), 401, 'la contraseña antigua ya no sirve');
const anaSession2 = await loginAs('login con la nueva contraseña', 'ana@ejemplo.co', 'nueva-clave-segura-12');
const anaToken2 = anaSession2.token;
const anaCsrf2 = anaSession2.csrf;
await expectStatus(await call('POST', '/api/v1/auth/reset-password', { body: { token: resetToken, new_password: 'otra-clave-nueva-12' } }), 400, 'el token de restablecimiento es de un solo uso');

// Refresco de sesión con cookies + CSRF
const refreshNoCookie = await call('POST', '/api/v1/auth/refresh', { csrf: anaCsrf2 });
assert.equal(refreshNoCookie.status, 401, 'refresh sin cookie → 401');
ok('refresh sin cookie → 401');
const refreshWrongCsrf = await call('POST', '/api/v1/auth/refresh', { cookieHeader: cookieHeader({ refresh_token: anaSession2.cookies.refresh_token }), csrf: 'csrf-falsificado' });
assert.equal(refreshWrongCsrf.status, 401, 'refresh con CSRF que no coincide → 401');
ok('refresh con CSRF que no coincide → 401');
const anaRefresh = await expectStatus(await call('POST', '/api/v1/auth/refresh', { cookieHeader: cookieHeader({ refresh_token: anaSession2.cookies.refresh_token }), csrf: anaCsrf2 }), 200, 'refresh de sesión con cookie y CSRF');
assert.match(anaRefresh.access_token, /^[0-9a-f]{64}$/);

// Retiro de consentimiento: suspende el acceso al expediente
await expectStatus(await call('POST', '/api/v1/me/consents', { token: brunoToken, csrf: brunoCsrf, body: { action: 'withdrawn', explicit: true } }), 201, 'retiro de consentimiento de Bruno');
await expectStatus(await call('GET', '/api/v1/me/observations', { token: brunoToken }), 403, 'expediente bloqueado tras el retiro');
await expectStatus(await call('GET', '/api/v1/me', { token: brunoToken }), 200, 'la cuenta sigue operativa tras el retiro');
await expectStatus(await call('POST', '/api/v1/me/consents', { token: brunoToken, csrf: brunoCsrf, body: { action: 'granted', purposes: ['personal_health_record'], explicit: true } }), 201, 'reactivación del consentimiento');

// Logout
await expectStatus(await call('POST', '/api/v1/auth/logout', { token: brunoToken, csrf: brunoCsrf, body: {} }), 200, 'logout de Bruno');
await expectStatus(await call('GET', '/api/v1/me', { token: brunoToken }), 401, 'token revocado tras logout');

// Eliminación completa de la cuenta de Ana
await expectStatus(await call('DELETE', '/api/v1/me/account', { token: anaToken2, csrf: anaCsrf2 }), 200, 'cuenta de Ana eliminada');
await expectStatus(await call('POST', '/api/v1/auth/login', { body: { email: 'ana@ejemplo.co', password: 'nueva-clave-segura-12' } }), 401, 'Ana ya no puede iniciar sesión');
// Eliminación en cascada verificada directamente en la base de datos.
const counts = await pool.query('SELECT (SELECT count(*) FROM users) AS users_total, (SELECT count(*) FROM observations) AS obs_total, (SELECT count(*) FROM audit_events) AS audit_total, (SELECT count(*) FROM risk_calculations) AS calc_total');
assert.equal(Number(counts.rows[0].users_total), 1, 'solo queda la cuenta de Bruno');
assert.equal(Number(counts.rows[0].obs_total), 9, 'las observaciones de Ana se eliminaron (quedan 9 de Bruno)');
assert.equal(Number(counts.rows[0].calc_total), 1, 'los cálculos de Ana se eliminaron (queda 1 de Bruno)');
assert.ok(Number(counts.rows[0].audit_total) > 0, 'la auditoría de Bruno se conserva');
ok('eliminación en cascada verificada en la base de datos');
const brunoReLogin = await expectStatus(await call('POST', '/api/v1/auth/login', { body: { email: 'bruno@ejemplo.co', password: 'otra-clave-segura-12' } }), 200, 'Bruno puede iniciar sesión tras la eliminación de Ana');
await expectStatus(await call('GET', '/api/v1/me', { token: brunoReLogin.access_token }), 200, 'la cuenta de Bruno no fue afectada');

// Vaciado del expediente: elimina los datos de salud, conserva cuenta y consentimiento
const brunoSession3 = await loginAs('reautenticación de Bruno', 'bruno@ejemplo.co', 'otra-clave-segura-12');
await expectStatus(await call('DELETE', '/api/v1/me/expediente', { token: brunoSession3.token }), 403, 'vaciado sin cabecera CSRF → 403');
const cleared = await expectStatus(await call('DELETE', '/api/v1/me/expediente', { token: brunoSession3.token, csrf: brunoSession3.csrf }), 200, 'expediente de Bruno vaciado');
assert.equal(cleared.cleared.observations, 9, 'se eliminaron las 9 observaciones (sintéticas)');
assert.equal(cleared.cleared.health_conditions, 1, 'se eliminó la condición sintética');
assert.equal(cleared.cleared.profile, 1, 'se eliminó el perfil sintético');
assert.equal(cleared.cleared.risk_calculations, 1, 'se eliminó el cálculo guardado');
assert.equal(cleared.cleared.cardiovascular_events, 0, 'no había antecedentes que eliminar');
ok('recuentos del vaciado correctos (perfil, 9 observaciones, 1 condición, 1 cálculo)');
const afterClearObs = await expectStatus(await call('GET', '/api/v1/me/observations', { token: brunoSession3.token }), 200, 'observaciones vacías tras el vaciado');
assert.equal(afterClearObs.items.length, 0);
const afterClearProfile = await expectStatus(await call('GET', '/api/v1/me/profile', { token: brunoSession3.token }), 200, 'perfil inexistente tras el vaciado');
assert.equal(afterClearProfile.exists, false);
const afterClearHistory = await expectStatus(await call('GET', '/api/v1/me/risk-calculations', { token: brunoSession3.token }), 200, 'historial vacío tras el vaciado');
assert.equal(afterClearHistory.items.length, 0);
const afterClearConsents = await expectStatus(await call('GET', '/api/v1/me/consents', { token: brunoSession3.token }), 200, 'consentimiento conservado tras el vaciado');
assert.equal(afterClearConsents.active, true);
await expectStatus(await call('GET', '/api/v1/me', { token: brunoSession3.token }), 200, 'la cuenta sigue operativa tras el vaciado');
const reseed = await expectStatus(await call('POST', '/api/v1/me/demo-data/seed', { token: brunoSession3.token, csrf: brunoSession3.csrf, body: {} }), 201, 'recarga sintética disponible tras vaciar');
assert.equal(reseed.observations_created, 9);
await expectStatus(await call('DELETE', '/api/v1/me/expediente', { cookieHeader: cookieHeader(brunoSession3.cookies), csrf: brunoSession3.csrf }), 401, 'vaciado con cookie pero sin token Bearer → 401 (la cookie de refresco no autoriza mutaciones)');

console.log(`\nE2E completadas: ${passed} comprobaciones superadas.`);
process.exit(0);
