/**
 * Capa de acceso a datos del modo servidor (PostgreSQL, versión alterna).
 *
 * Toda la información de cuentas y expedientes vive en PostgreSQL. El esquema
 * replica las entidades del modo local (IndexedDB) y del backend Flask:
 * una cuenta por persona, un perfil por cuenta y registros de salud siempre
 * identificados por su propietario. El aislamiento entre cuentas se aplica en
 * la capa de acceso (router.js): toda consulta filtra por user_id, el
 * equivalente funcional del Row-Level Security de PostgreSQL.
 *
 * Fechas y marcas de tiempo se almacenan como texto ISO 8601 UTC (el formato
 * exacto que consume la aplicación), de modo que el ordenamiento lexicográfico
 * coincide con el cronológico y no hay divergencias de análisis de tipos entre
 * controladores (pg y pg-mem).
 *
 * El esquema se crea con CREATE TABLE IF NOT EXISTS en el primer arranque de
 * cada instancia (auto-migración idempotente); no se necesitan migraciones
 * manuales para un despliegue nuevo.
 */

// Declaraciones DDL separadas para ejecutarlas una a una (compatibilidad con
// pg y pg-mem, que no admiten varias sentencias por consulta parametrizada).
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    status text NOT NULL,
    adult_attested_at text,
    account_notice_version text,
    account_notice_sha256 text,
    created_at text NOT NULL,
    last_login_at text
  )`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL,
    csrf_token_hash text NOT NULL,
    created_at text NOT NULL,
    last_seen_at text NOT NULL,
    expires_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS action_tokens (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL,
    purpose text NOT NULL,
    expires_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS consent_events (
    id text PRIMARY KEY,
    user_id text NOT NULL,
    scope text NOT NULL,
    action text NOT NULL,
    notice_version text NOT NULL,
    notice_sha256 text NOT NULL,
    purposes jsonb NOT NULL,
    explicit boolean NOT NULL,
    recorded_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS user_profiles (
    user_id text PRIMARY KEY,
    date_of_birth text,
    sex_for_reference_model text,
    country_code text NOT NULL,
    smoking_status text NOT NULL,
    has_hypertension_diagnosis boolean,
    hypertension_type text NOT NULL,
    has_diabetes_diagnosis boolean,
    has_chronic_kidney_disease boolean,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS observations (
    id text PRIMARY KEY,
    user_id text NOT NULL,
    code text NOT NULL,
    value text NOT NULL,
    unit text NOT NULL,
    observed_at text NOT NULL,
    source text NOT NULL,
    synthetic_demo boolean NOT NULL DEFAULT false,
    archived_at text,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS health_conditions (
    id text PRIMARY KEY,
    user_id text NOT NULL,
    code text NOT NULL,
    display_name text NOT NULL,
    status text NOT NULL,
    source text NOT NULL,
    onset_date text,
    recorded_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS cardiovascular_events (
    id text PRIMARY KEY,
    user_id text NOT NULL,
    event_type text NOT NULL,
    event_date text,
    source text NOT NULL,
    details text,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS risk_calculations (
    id text PRIMARY KEY,
    user_id text NOT NULL,
    model_code text NOT NULL,
    model_version text NOT NULL,
    risk_percent double precision NOT NULL,
    horizon_years integer NOT NULL,
    input_snapshot jsonb NOT NULL,
    computed_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_events (
    id text PRIMARY KEY,
    user_id text NOT NULL,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id text,
    details jsonb,
    at text NOT NULL
  )`,
];

export function createDb(pool) {
  let schemaPromise = null;

  /** Auto-migración idempotente: se ejecuta una vez por instancia. */
  function ensureSchema() {
    if (!schemaPromise) {
      schemaPromise = (async () => {
        for (const statement of SCHEMA_STATEMENTS) {
          await pool.query(statement);
        }
      })().catch((error) => {
        schemaPromise = null; // Permite reintentar en el siguiente arranque en frío.
        throw error;
      });
    }
    return schemaPromise;
  }

  /**
   * Transacción explícita. Si el pool no expone connect() (pg-mem en pruebas),
   * se degrada a consultas directas con la misma secuencia.
   */
  async function withTransaction(work) {
    if (typeof pool.connect !== 'function') {
      return work({ query: (text, params) => pool.query(text, params) });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* La conexión ya falló. */ }
      throw error;
    } finally {
      if (typeof client.release === 'function') client.release();
    }
  }

  return {
    pool,
    ensureSchema,
    withTransaction,
    query: (text, params) => pool.query(text, params),
  };
}
