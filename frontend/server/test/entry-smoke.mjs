/**
 * Smoke test de la función de entrada api/[...path].js (selección de
 * arquitectura). La ruta serverless completa se valida en e2e.mjs contra el
 * router real; aquí se comprueba el comportamiento del borde: sin
 * DATABASE_URL (modo local), con BACKEND_ORIGIN (proxy heredado) y con
 * DATABASE_URL (/api/config responde sin tocar la base).
 *
 * Uso: node server/test/entry-smoke.mjs
 */

import assert from 'node:assert/strict';
import entry from '../../api/[...path].js';

function mockReq(method, path) {
  return { method, url: path, headers: { host: 'psiquikam-risk-test.example' }, body: undefined };
}

function mockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    headersSent: false,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    end(payload) { this.headersSent = true; if (payload !== undefined) this.body = String(payload); },
  };
  return res;
}

async function call(method, path) {
  const res = mockRes();
  await entry(mockReq(method, path), res);
  let json = null;
  try { json = res.body ? JSON.parse(res.body) : null; } catch { json = null; }
  return { status: res.statusCode, json };
}

delete process.env.DATABASE_URL;
delete process.env.BACKEND_ORIGIN;
delete process.env.PSIQUIKAM_BACKEND_PROXY_SECRET;

// Sin base de datos ni backend: modo local en el navegador.
const localConfig = await call('GET', '/api/config');
assert.equal(localConfig.status, 200);
assert.equal(localConfig.json.mode, 'local');
console.log('ok — /api/config sin DATABASE_URL informa modo local');
const apiDown = await call('GET', '/api/v1/me');
assert.equal(apiDown.status, 503);
assert.equal(apiDown.json.error.code, 'api_not_configured');
console.log('ok — /api/v1/* sin base de datos responde 503 api_not_configured');

// Proxy heredado a backend Flask propio: /api/config se responde en el borde.
process.env.BACKEND_ORIGIN = 'https://backend-flask.example';
process.env.PSIQUIKAM_BACKEND_PROXY_SECRET = 's'.repeat(48);
const proxyConfig = await call('GET', '/api/config');
assert.equal(proxyConfig.status, 200);
assert.equal(proxyConfig.json.mode, 'server');
assert.equal(proxyConfig.json.api, 'proxy');
console.log('ok — /api/config con BACKEND_ORIGIN informa modo servidor (proxy)');

// Modo base de datos: /api/config responde en el borde sin abrir conexión
// (describe la configuración del despliegue, no la salud de la base).
delete process.env.BACKEND_ORIGIN;
delete process.env.PSIQUIKAM_BACKEND_PROXY_SECRET;
process.env.DATABASE_URL = 'postgresql://usuario:contrasena@ep-inexistente.region.aws.neon.tech/neondb?sslmode=require';
const dbConfig = await call('GET', '/api/config');
assert.equal(dbConfig.status, 200);
assert.equal(dbConfig.json.mode, 'server');
assert.equal(dbConfig.json.api, 'serverless-v1');
console.log('ok — /api/config con DATABASE_URL responde en el borde (sin conexión a la base)');

console.log('\nSmoke test de la función de entrada: 4 comprobaciones superadas.');
process.exit(0);
