/**
 * Modelo de datos local de Psiquikam Risk (IndexedDB, esquema versionado).
 *
 * Toda la información de la cuenta y del expediente cardiovascular vive en
 * este navegador. El esquema replica las entidades y relaciones del backend
 * Flask/PostgreSQL (ver backend/app/models.py): una cuenta por persona, un
 * perfil por cuenta, y registros de salud siempre identificados por su
 * propietario. El aislamiento entre cuentas se aplica en la capa de acceso
 * (localApi.ts): toda lectura y escritura filtra por user_id, el equivalente
 * funcional del Row-Level Security de PostgreSQL.
 *
 * ── Esquema (versión 1) ──────────────────────────────────────────────
 * users                    (id)                      índice único: email
 *   └─ sessions            (token)                   por user_id
 *   └─ action_tokens      (token)                   por user_id + purpose
 *   └─ consent_events     (id)                      por user_id + recorded_at
 *   └─ profiles           (user_id = 1:1 con users) por user_id (único)
 *   └─ observations       (id)                      por user_id; por user_id+code
 *   └─ conditions         (id)                      por user_id + recorded_at
 *   └─ cardiovascular_events (id)                   por user_id + created_at
 *   └─ risk_calculations  (id)                      por user_id; por user_id+computed_at
 *   └─ audit_events       (id)                      por user_id + at
 *
 * Nota de migración: para evolucionar el esquema, incrementa DB_VERSION y
 * añade la lógica incremental en onUpgradeNeeded (IndexedDB conserva el
 * contenido de los almacenes existentes entre versiones).
 */

export const DB_NAME = 'psiquikam-risk';
export const DB_VERSION = 1;

export const STORES = {
  users: 'users',
  sessions: 'sessions',
  actionTokens: 'action_tokens',
  consentEvents: 'consent_events',
  profiles: 'profiles',
  observations: 'observations',
  conditions: 'conditions',
  cardiovascularEvents: 'cardiovascular_events',
  riskCalculations: 'risk_calculations',
  auditEvents: 'audit_events',
} as const;

export type StoreName = typeof STORES[keyof typeof STORES];

import type { PasswordHash } from './crypto';

export interface UserRecord {
  id: string;
  email: string;
  password: PasswordHash;
  status: 'active';
  created_at: string;
  adult_attested_at: string;
  account_notice: { version: string; sha256: string; accepted_at: string };
  email_verified_at: string;
}

export interface SessionRecord {
  token: string;
  user_id: string;
  csrf_token: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

export interface ActionTokenRecord {
  token: string;
  user_id: string;
  purpose: 'password_reset';
  expires_at: string;
}

export interface ConsentEventRecord {
  id: string;
  user_id: string;
  scope: 'health';
  action: 'granted' | 'withdrawn';
  notice_version: string;
  notice_sha256: string;
  purposes: string[];
  explicit: boolean;
  recorded_at: string;
}

export interface ProfileRecord {
  user_id: string;
  date_of_birth: string | null;
  sex_for_reference_model: 'female' | 'male' | 'not_specified' | null;
  country_code: string;
  smoking_status: 'never' | 'former' | 'current' | 'unknown';
  has_hypertension_diagnosis: boolean | null;
  hypertension_type: 'primary' | 'secondary' | 'unknown';
  has_diabetes_diagnosis: boolean | null;
  has_chronic_kidney_disease: boolean | null;
  updated_at: string;
}

export interface ObservationRecord {
  id: string;
  user_id: string;
  code: string;
  value: string;
  unit: string;
  observed_at: string;
  source: string;
  archived_at: string | null;
  synthetic_demo: boolean;
}

export interface ConditionRecord {
  id: string;
  user_id: string;
  code: string;
  display_name: string;
  status: 'active' | 'resolved' | 'unknown';
  source: 'self_reported' | 'clinician_reported';
  onset_date: string | null;
  recorded_at: string;
}

export interface CardiovascularEventRecord {
  id: string;
  user_id: string;
  event_type: string;
  event_date: string | null;
  source: string;
  details: string | null;
  created_at: string;
}

export interface RiskCalculationRecord {
  id: string;
  user_id: string;
  model_code: string;
  model_version: string;
  risk_percent: number;
  horizon_years: number;
  input_snapshot: Record<string, unknown>;
  computed_at: string;
}

export interface AuditEventRecord {
  id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  at: string;
  details: Record<string, unknown> | null;
}

function onUpgradeNeeded(event: IDBVersionChangeEvent): void {
  const db = (event.target as IDBOpenDBRequest).result;
  if (!db.objectStoreNames.contains(STORES.users)) {
    const users = db.createObjectStore(STORES.users, { keyPath: 'id' });
    users.createIndex('by_email', 'email', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.sessions)) {
    const sessions = db.createObjectStore(STORES.sessions, { keyPath: 'token' });
    sessions.createIndex('by_user', 'user_id', { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.actionTokens)) {
    const tokens = db.createObjectStore(STORES.actionTokens, { keyPath: 'token' });
    tokens.createIndex('by_user_purpose', ['user_id', 'purpose'], { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.consentEvents)) {
    const consents = db.createObjectStore(STORES.consentEvents, { keyPath: 'id' });
    consents.createIndex('by_user_recorded', ['user_id', 'recorded_at'], { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.profiles)) {
    const profiles = db.createObjectStore(STORES.profiles, { keyPath: 'user_id' });
    profiles.createIndex('by_user', 'user_id', { unique: true });
  }
  if (!db.objectStoreNames.contains(STORES.observations)) {
    const observations = db.createObjectStore(STORES.observations, { keyPath: 'id' });
    observations.createIndex('by_user', 'user_id', { unique: false });
    observations.createIndex('by_user_code', ['user_id', 'code'], { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.conditions)) {
    const conditions = db.createObjectStore(STORES.conditions, { keyPath: 'id' });
    conditions.createIndex('by_user_recorded', ['user_id', 'recorded_at'], { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.cardiovascularEvents)) {
    const events = db.createObjectStore(STORES.cardiovascularEvents, { keyPath: 'id' });
    events.createIndex('by_user_created', ['user_id', 'created_at'], { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.riskCalculations)) {
    const calculations = db.createObjectStore(STORES.riskCalculations, { keyPath: 'id' });
    calculations.createIndex('by_user', 'user_id', { unique: false });
    calculations.createIndex('by_user_computed', ['user_id', 'computed_at'], { unique: false });
  }
  if (!db.objectStoreNames.contains(STORES.auditEvents)) {
    const audit = db.createObjectStore(STORES.auditEvents, { keyPath: 'id' });
    audit.createIndex('by_user_at', ['user_id', 'at'], { unique: false });
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

/** Abre la base de datos local (una sola conexión compartida por pestaña). */
export function openLocalDatabase(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Este navegador no admite almacenamiento local (IndexedDB); no es posible crear el expediente.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = onUpgradeNeeded;
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('No fue posible abrir la base de datos local del navegador.'));
  });
  return dbPromise;
}

export class LocalDatabaseError extends Error {}

async function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new LocalDatabaseError('Error en la base de datos local.'));
  });
}

async function runInTransaction(
  stores: StoreName | StoreName[],
  mode: IDBTransactionMode,
  run: (transaction: IDBTransaction) => void,
): Promise<void> {
  const db = await openLocalDatabase();
  const list = Array.isArray(stores) ? stores : [stores];
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(list, mode);
    run(transaction);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new LocalDatabaseError('Error en la base de datos local.'));
    transaction.onabort = () => reject(transaction.error ?? new LocalDatabaseError('Operación abortada en la base de datos local.'));
  });
}

/** Lee un registro por clave. */
export async function getRecord<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openLocalDatabase();
  return requestToPromise(
    db.transaction(store, 'readonly').objectStore(store).get(key) as IDBRequest<T | undefined>,
  );
}

/** Guarda (inserta o reemplaza) un registro por clave. */
export async function putRecord<T>(store: StoreName, value: T): Promise<void> {
  return runInTransaction(store, 'readwrite', (transaction) => {
    transaction.objectStore(store).put(value as unknown as Record<string, unknown> as never);
  });
}

/** Elimina un registro por clave. */
export async function deleteRecord(store: StoreName, key: IDBValidKey): Promise<void> {
  return runInTransaction(store, 'readwrite', (transaction) => {
    transaction.objectStore(store).delete(key);
  });
}

/** Devuelve todos los registros de un almacén (sin filtro de usuario). */
export async function getAllRecords<T>(store: StoreName): Promise<T[]> {
  const db = await openLocalDatabase();
  return requestToPromise(db.transaction(store, 'readonly').objectStore(store).getAll() as IDBRequest<T[]>);
}

/**
 * Devuelve todos los registros que pertenecen a un usuario (aislamiento por
 * propietario). Funciona sobre cualquier almacén con campo user_id, use o no
 * índice: el volumen de un expediente personal no justifica índices para el
 * filtrado, y así los almacenes con índices compuestos quedan cubiertos.
 */
export async function getAllByUser<T extends { user_id: string }>(store: StoreName, userId: string): Promise<T[]> {
  const all = await getAllRecords<T>(store);
  return all.filter((record) => record.user_id === userId);
}

/** Elimina todos los registros de un usuario en un almacén (derecho de supresión). */
export async function deleteAllByUser<T extends { user_id: string }>(store: StoreName, userId: string): Promise<number> {
  const all = await getAllRecords<T>(store);
  const db = await openLocalDatabase();
  return new Promise((resolve, reject) => {
    let deleted = 0;
    const transaction = db.transaction(store, 'readwrite');
    const objectStore = transaction.objectStore(store);
    transaction.oncomplete = () => resolve(deleted);
    transaction.onerror = () => reject(transaction.error ?? new LocalDatabaseError('No fue posible eliminar los registros.'));
    for (const record of all) {
      if (record.user_id !== userId) continue;
      // Cada almacén define su clave (id, token o el propio user_id del perfil).
      const key: unknown = 'id' in record ? (record as { id: unknown }).id
        : 'token' in record ? (record as { token: unknown }).token
        : userId;
      if (typeof key === 'string' || typeof key === 'number') {
        objectStore.delete(key);
        deleted += 1;
      }
    }
  });
}

// Reexporta el helper de transacciones multi-almacín para uso de localApi.
export { runInTransaction };
