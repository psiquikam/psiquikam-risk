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
 * manuales para un despliegue nuevo. El arranque se serializa entre instancias
 * con pg_advisory_lock (evita la carrera 23505 en el catálogo pg_type cuando
 * dos arranques en frío coinciden) y, si detecta un esquema heredado
 * incompatible (p. ej. el de Flask/Alembic de la guía de preproducción), lo
 * reconstruye de forma quirúrgica: elimina solo las tablas que colisionan con
 * este esquema y solo si están vacías (más el metadato de Alembic); el resto
 * de tablas de la base — datos ajenos a la aplicación — no se tocan. Con datos
 * en una tabla que colisiona, aborta con un error explícito y no elimina nada.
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

// Clave arbitraria y estable del candado de arranque entre instancias.
const BOOTSTRAP_LOCK_KEY = 744217389;

// Nombres de las tablas propias, derivados de las declaraciones anteriores.
const SCHEMA_TABLE_NAMES = SCHEMA_STATEMENTS.map(
  (statement) => /^CREATE TABLE IF NOT EXISTS (\w+)/.exec(statement)?.[1],
).filter(Boolean);

/** Identificador delimitado de forma segura entre comillas dobles. */
function quotedIdentifier(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

export function createDb(pool) {
  let schemaPromise = null;

  /**
   * Consulta tolerante: pg-mem (pruebas) no implementa todo el catálogo de
   * PostgreSQL; si la introspección no está disponible devuelve null y el
   * arranque degrada al DDL simple de siempre.
   */
  async function softQuery(db, text, params) {
    try {
      return await db.query(text, params);
    } catch {
      return null;
    }
  }

  /**
   * ¿Existe public.users sin la columna account_notice_version? Es la firma
   * de un esquema heredado incompatible (p. ej. Flask/Alembic).
   */
  async function legacySchemaDetected(db) {
    const reg = await softQuery(db, `SELECT to_regclass('public.users') AS reg`);
    if (!reg || !reg.rows?.length || !reg.rows[0].reg) return false;
    const col = await softQuery(
      db,
      `SELECT 1 AS present FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'users'
         AND column_name = 'account_notice_version' LIMIT 1`,
    );
    if (!col) return false; // catálogo no disponible: no tocar nada.
    return col.rows.length === 0;
  }

  /**
   * Reconstrucción quirúrgica del esquema heredado: se eliminan SOLO las
   * tablas que colisionan con este esquema (más el metadato de migraciones
   * de Alembic) y solo si están vacías. El resto de tablas de la base — p. ej.
   * playing_with_neon del tutorial de Neon — no se consulta ni se elimina:
   * son datos ajenos a la aplicación. Con una sola fila en una tabla que
   * colisiona se aborta con un error explícito y NO se elimina nada.
   */
  async function rebuildLegacySchema(db) {
    const tables = await softQuery(
      db,
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    if (!tables || !tables.rows?.length) return; // sin catálogo: el DDL IF NOT EXISTS conserva lo existente.
    const existing = tables.rows.map((row) => String(row.table_name));
    const toDrop = existing.filter(
      (name) => SCHEMA_TABLE_NAMES.includes(name) || name === 'alembic_version',
    );
    for (const name of toDrop) {
      if (name === 'alembic_version') continue; // metadato de migraciones, sin datos del usuario.
      const counted = await softQuery(db, `SELECT count(*) AS n FROM ${quotedIdentifier(name)}`);
      const rows = counted ? Number(counted.rows?.[0]?.n ?? NaN) : NaN;
      if (!Number.isFinite(rows) || rows > 0) {
        throw new Error(
          `Esquema heredado incompatible y con datos en la tabla "${name}" ` +
            `(${Number.isFinite(rows) ? rows : 'recuento no disponible'} filas). No se eliminó nada ` +
            'ni se tocó ninguna otra tabla de la base. Si esos datos importan, expórtelos primero; ' +
            'luego elimine esa tabla en el editor SQL de Neon y reintente.',
        );
      }
    }
    for (const name of toDrop) {
      await db.query(`DROP TABLE IF EXISTS ${quotedIdentifier(name)} CASCADE`);
    }
    console.log(
      'psiquikam-db: tablas heredadas incompatibles (vacías) reconstruidas; ' +
        'las tablas ajenas a la aplicación quedaron intactas',
    );
  }

  /**
   * Arranque serializado: un único cliente por instancia y, en PostgreSQL
   * real, pg_advisory_lock impide que dos arranques en frío concurrentes
   * crucen sus CREATE TABLE (error 23505 en pg_type). Si el candado no está
   * disponible (pg-mem), se ejecuta la misma secuencia sin serializar.
   */
  async function withBootstrapClient(work) {
    if (typeof pool.connect !== 'function') {
      return work({ query: (text, params) => pool.query(text, params) });
    }
    const client = await pool.connect();
    let locked = false;
    try {
      try {
        await client.query('SELECT pg_advisory_lock($1)', [BOOTSTRAP_LOCK_KEY]);
        locked = true;
      } catch {
        // Catálogo sin candados de asesoría: continuar sin serializar.
      }
      return await work(client);
    } finally {
      if (locked) {
        try { await client.query('SELECT pg_advisory_unlock($1)', [BOOTSTRAP_LOCK_KEY]); } catch { /* sin efecto */ }
      }
      if (typeof client.release === 'function') client.release();
    }
  }

  /** Auto-migración idempotente: se ejecuta una vez por instancia. */
  function ensureSchema() {
    if (!schemaPromise) {
      schemaPromise = (async () => {
        await withBootstrapClient(async (db) => {
          if (await legacySchemaDetected(db)) {
            await rebuildLegacySchema(db);
          }
          for (const statement of SCHEMA_STATEMENTS) {
            await db.query(statement);
          }
        });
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
