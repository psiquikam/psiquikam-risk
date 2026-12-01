const https = require('node:https');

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

function respondError(res, statusCode, message) {
  if (res.headersSent) return res.end();
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify({ error: { code: 'upstream_unavailable', message } }));
}

module.exports = async function handler(req, res) {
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
};
