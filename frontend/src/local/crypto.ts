/**
 * Primitivas criptográficas del modo local (Web Crypto API).
 *
 * La contraseña nunca se almacena en texto claro: se deriva un hash
 * PBKDF2-SHA256 con sal aleatoria de 128 bits y 210.000 iteraciones
 * (OWASP 2023 recomienda ≥ 600.000 para PBKDF2-SHA256; este valor se
 * documenta como compromiso deliberado de rendimiento en navegadores
 * de gama baja, y puede ajustarse sin migración porque cada registro
 * guarda sus propios parámetros).
 *
 * Requiere contexto seguro (https o localhost). El despliegue de
 * producción en Vercel sirve siempre por HTTPS.
 */

const PBKDF2_ITERATIONS = 210_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;

export type PasswordHash = {
  algo: 'PBKDF2-SHA256';
  salt: string;
  hash: string;
  iterations: number;
};

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function subtle(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Este navegador no permite operaciones criptográficas seguras (se requiere HTTPS).');
  }
  return crypto.subtle;
}

/** Genera un token aleatorio URL-safe (por defecto 256 bits). */
export function randomToken(bytes = 32): string {
  const values = new Uint8Array(bytes);
  crypto.getRandomValues(values);
  return toBase64Url(values);
}

/** SHA-256 de un texto en hexadecimal (igual que hashlib.sha256 del backend). */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await subtle().digest('SHA-256', new TextEncoder().encode(text));
  return toHex(digest);
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const keyMaterial = await subtle().importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    keyMaterial,
    KEY_BITS,
  );
  return toHex(bits);
}

/** Deriva el hash de una contraseña con una sal nueva. */
export async function hashPassword(password: string): Promise<PasswordHash> {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new Error('La contraseña debe tener entre 12 y 256 caracteres');
  }
  const salt = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(salt);
  return {
    algo: 'PBKDF2-SHA256',
    salt: toBase64Url(salt),
    hash: await derive(password, salt, PBKDF2_ITERATIONS),
    iterations: PBKDF2_ITERATIONS,
  };
}

/** Verifica una contraseña contra un hash almacenado, en tiempo aproximadamente constante. */
export async function verifyPassword(stored: PasswordHash | null, password: string): Promise<boolean> {
  const reference = stored ?? {
    algo: 'PBKDF2-SHA256' as const,
    salt: 'AAAAAAAAAAAAAAAAAAAAAA',
    hash: '0000000000000000000000000000000000000000000000000000000000000000',
    iterations: PBKDF2_ITERATIONS,
  };
  try {
    const candidate = await derive(password, fromBase64Url(reference.salt), reference.iterations);
    // Comparación en tiempo constante sobre cadenas del mismo formato.
    if (candidate.length !== reference.hash.length) return false;
    let difference = 0;
    for (let i = 0; i < candidate.length; i++) difference |= candidate.charCodeAt(i) ^ reference.hash.charCodeAt(i);
    return difference === 0 && stored !== null;
  } catch {
    return false;
  }
}
