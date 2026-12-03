/**
 * Utilidades HTTP del router serverless: errores de API, respuestas JSON,
 * lectura de cuerpo y cookies.
 *
 * El contrato de errores replica el del backend original y del modo local:
 * `{ "error": { "code", "message" } }`, que el cliente muestra directamente.
 */

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function sendJson(res, status, payload) {
  if (res.headersSent) { res.end(); return; }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(payload));
}

export function sendError(res, status, code, message) {
  return sendJson(res, status, { error: { code, message } });
}

/**
 * Lee el cuerpo JSON. El runtime de funciones de Vercel ya entrega el cuerpo
 * analizado en req.body (objeto, Buffer o cadena); en otros entornos (pruebas
 * locales) se recoge del flujo con un límite de 1 MB.
 */
export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const parse = (text) => {
      try {
        resolve(JSON.parse(text || '{}'));
      } catch {
        reject(new ApiError(400, 'invalid_json', 'El cuerpo de la solicitud no es JSON válido'));
      }
    };
    if (req.body !== undefined) {
      if (Buffer.isBuffer(req.body)) return parse(req.body.toString('utf8'));
      if (typeof req.body === 'string') return parse(req.body);
      if (typeof req.body === 'object') return resolve(req.body);
      return resolve({});
    }
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > 1_000_000) {
        settled = true;
        reject(new ApiError(413, 'payload_too_large', 'La solicitud es demasiado grande'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!settled) { settled = true; parse(Buffer.concat(chunks).toString('utf8')); } });
    req.on('error', (error) => { if (!settled) { settled = true; reject(error); } });
  });
}

export function parseCookies(headerValue) {
  const cookies = {};
  const header = Array.isArray(headerValue) ? headerValue.join(';') : headerValue;
  if (!header || typeof header !== 'string') return cookies;
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const equals = trimmed.indexOf('=');
    if (equals <= 0) continue;
    const name = trimmed.slice(0, equals).trim();
    let value = trimmed.slice(equals + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try { cookies[name] = decodeURIComponent(value); } catch { cookies[name] = value; }
  }
  return cookies;
}
