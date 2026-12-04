/**
 * Función serverless de la API de Psiquikam Risk (gateway único /api/*).
 *
 * Tres arquitecturas seleccionadas por variables de entorno, en orden:
 *
 * 1. **Modo servidor con base de datos (versión alterna, recomendada):** con
 *    `DATABASE_URL` (PostgreSQL administrado, p. ej. Neon gratuito) la función
 *    sirve la API completa sin ningún otro servidor: cuentas (scrypt +
 *    tokens opacos), expediente con consentimiento explícito, validación de
 *    dominio y cálculo SCORE2-PURE. El esquema se auto-migra en el arranque.
 *    /api/config se responde en el borde (independiente de la salud de la
 *    base). Implementación en ../server/router.js.
 *
 * 2. **Proxy a backend Flask propio (heredado):** con `BACKEND_ORIGIN` +
 *    `PSIQUIKAM_BACKEND_PROXY_SECRET` las solicitudes /api/v1/* se reenvían
 *    al backend (Render u otro host) con un secreto de servicio que nunca
 *    llega al navegador. Ver docs/deployment/preproduction-render-neon-vercel.md.
 *
 * 3. **Modo local (predeterminado):** sin base de datos ni backend, `/api/config`
 *    informa `{ mode: 'local' }` y la aplicación funciona íntegramente en el
 *    navegador (IndexedDB + Web Crypto); el resto de rutas responde 503.
 */

import https from 'node:https';
import pg from 'pg';
import { createRequestHandler } from '../server/router.js';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
]);

function respondJson(res, statusCode, payload) {
  if (res.headersSent) { res.end(); return; }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function respondError(res, statusCode, message) {
  respondJson(res, statusCode, { error: { code: 'upstream_unavailable', message } });
}

// ─── Arquitectura 1: API serverless propia con PostgreSQL ───────────────

let serverlessHandler = null;

function getServerlessHandler() {
  if (!serverlessHandler) {
    const connectionString = process.env.DATABASE_URL;
    const pool = new pg.Pool({
      connectionString,
      max: 5, // Neon gratuito: pool reducido y caducidad para el autosuspend.
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 15000,
    });
    serverlessHandler = createRequestHandler({ pool, publicBaseUrl: process.env.PUBLIC_BASE_URL });
  }
  return serverlessHandler;
}

// ─── Arquitectura 2: proxy heredado a backend Flask propio ───────────────

async function proxyToBackend(req, res) {
  const backendOrigin = process.env.BACKEND_ORIGIN;
  const proxySecret = process.env.PSIQUIKAM_BACKEND_PROXY_SECRET;

  if (!backendOrigin || !proxySecret || proxySecret.length < 32) {
    return respondError(res, 503, 'El gateway de API no está configurado');
  }

  let base;
  let target;
  try {
    base = new URL(backendOrigin);
    if (base.protocol !== 'https:') throw new Error('HTTPS is required');
    target = new URL(req.url || '/api/', base);
    if (target.origin !== base.origin || !target.pathname.startsWith('/api/')) {
      return respondError(res, 404, 'Recurso no encontrado');
    }
  } catch {
    return respondError(res, 503, 'La URL del backend no es válida');
  }

  const headers = {};
  for (const [name, value] of Object.entries(req.headers || {})) {
    if (value === undefined || HOP_BY_HOP_HEADERS.has(name.toLowerCase())) continue;
    // Never accept a client-supplied gateway key; overwrite it below.
    if (name.toLowerCase() === 'x-psiquikam-proxy-key') continue;
    headers[name] = value;
  }
  headers.host = target.host;
  headers['x-psiquikam-proxy-key'] = proxySecret;
  headers['x-forwarded-proto'] = 'https';
  if (req.headers.host) headers['x-forwarded-host'] = req.headers.host;

  // Vercel's Node function runtime parses JSON bodies into req.body. Serialize
  // that parsed value back to JSON; this app's API contract uses JSON only.
  let body;
  const method = String(req.method || 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return respondError(res, 405, 'Método no permitido');
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) {
      body = req.body;
    } else if (typeof req.body === 'string') {
      body = Buffer.from(req.body, 'utf8');
    } else {
      body = Buffer.from(JSON.stringify(req.body), 'utf8');
    }
    headers['content-length'] = String(body.length);
  }

  const upstream = https.request(target, {
    method,
    headers,
    timeout: 20000,
  }, (upstreamResponse) => {
    res.statusCode = upstreamResponse.statusCode || 502;
    for (const [name, value] of Object.entries(upstreamResponse.headers)) {
      if (value === undefined || HOP_BY_HOP_HEADERS.has(name.toLowerCase())) continue;
      // Preserve multiple Set-Cookie headers (refresh + CSRF cookies).
      res.setHeader(name, value);
    }
    res.setHeader('Cache-Control', 'no-store');
    upstreamResponse.pipe(res);
  });

  upstream.on('timeout', () => upstream.destroy(new Error('API upstream timeout')));
  upstream.on('error', () => respondError(res, 502, 'No fue posible conectar con la API'));

  if (body && body.length) upstream.write(body);
  upstream.end();
}

// ─── Selección de arquitectura ───────────────────────────────────────────

export default async function handler(req, res) {
  let pathname = '/api/';
  try {
    pathname = new URL(req.url || '/api/', 'https://psiquikam-risk.vercel.app').pathname;
  } catch {
    pathname = '/api/';
  }

  // 1. Base de datos configurada: API serverless completa.
  if (process.env.DATABASE_URL) {
    // /api/config describe la configuración del despliegue, no la salud de la
    // base de datos: responde en el borde aunque el arranque del esquema no
    // haya completado (p. ej. durante una reconstrucción controlada de
    // esquema heredado) o la base esté suspendida.
    if (pathname === '/api/config' && String(req.method || 'GET').toUpperCase() === 'GET') {
      return respondJson(res, 200, { mode: 'server', app: 'psiquikam-risk', api: 'serverless-v1' });
    }
    return getServerlessHandler()(req, res);
  }

  // 2. Backend Flask propio: proxy heredado para /api/v1/*.
  if (process.env.BACKEND_ORIGIN && process.env.PSIQUIKAM_BACKEND_PROXY_SECRET) {
    if (pathname === '/api/config') {
      // El backend Flask no expone /api/config; se responde en el borde.
      return respondJson(res, 200, { mode: 'server', app: 'psiquikam-risk', api: 'proxy' });
    }
    if (pathname.startsWith('/api/')) return proxyToBackend(req, res);
    return respondError(res, 404, 'Recurso no encontrado');
  }

  // 3. Sin base de datos ni backend: modo local en el navegador.
  if (pathname === '/api/config') {
    return respondJson(res, 200, { mode: 'local', app: 'psiquikam-risk' });
  }
  return respondJson(res, 503, {
    error: {
      code: 'api_not_configured',
      message: 'La API con base de datos no está activa en este despliegue (falta configurar DATABASE_URL). La aplicación funciona íntegramente en modo local en el navegador.',
    },
  });
}
