/**
 * Autenticación del modo servidor: hash de contraseñas con scrypt,
 * tokens opacos de sesión y cookies.
 *
 * - La contraseña nunca se almacena ni viaja en claro: se deriva un hash
 *   scrypt (N=16384, r=8, p=1, clave de 64 bytes, sal aleatoria de 128 bits
 *   por cuenta; parámetros de la guía OWASP para scrypt). La verificación es
 *   en tiempo constante y con retraso uniforme para cuentas inexistentes.
 * - Sesiones con token opaco de 256 bits: en la base de datos solo se guarda
 *   su SHA-256. Ventana renovable de 14 días (idéntica al modo local).
 * - Tokens de acción (restablecimiento de contraseña): un solo uso, 60 minutos.
 */

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export class AuthError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** Valida la contraseña con la misma regla que el modo local (12-256). */
export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new AuthError('La contraseña debe tener entre 12 y 256 caracteres', 'invalid_password');
  }
  return password;
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password.normalize('NFKC'), salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P,
  });
  return [
    'scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P,
    salt.toString('base64'), derived.toString('base64'),
  ].join('$');
}

export async function verifyPassword(storedHash, password) {
  try {
    const parts = String(storedHash).split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltB64, hashB64] = parts;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const derived = await scrypt(password.normalize('NFKC'), salt, expected.length, {
      N: Number(n), r: Number(r), p: Number(p),
    });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Hash uniforme para retrasar igual con cuentas inexistentes. */
export async function dummyVerifyPassword() {
  const stored = await hashPassword('psiquikam-dummy-delay-0001');
  await verifyPassword(stored, 'otra-contrasena-completamente-distinta');
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export const SESSION_DAYS = 14;
export const RESET_TOKEN_MINUTES = 60;

// ─── Cookies de sesión ──────────────────────────────────────────────────
// refresh_token: HttpOnly, limitada a /api/v1/auth (el navegador nunca la
// expone a JavaScript). csrf_token: legible por el cliente para el patrón
// double-submit en las mutaciones (X-CSRF-Token).

export function sessionCookies(refreshToken, csrfToken, maxAgeSeconds) {
  return [
    `refresh_token=${refreshToken}; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`,
    `csrf_token=${csrfToken}; Path=/; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`,
  ];
}

export function clearedSessionCookies() {
  return [
    'refresh_token=; Path=/api/v1/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
    'csrf_token=; Path=/; Secure; SameSite=Lax; Max-Age=0',
  ];
}
