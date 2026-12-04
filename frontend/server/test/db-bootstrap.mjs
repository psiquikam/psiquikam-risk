/**
 * Test del arranque autorecuperable de server/lib/db.js:
 *
 * Caso A: base con esquema heredado de Flask/Alembic (users SIN
 *         account_notice_version, alembic_version CON una fila) y una tabla
 *         ajena con datos (playing_with_neon, 30 filas) → ensureSchema debe
 *         reconstruir solo las tablas que colisionan y dejar intacta la ajena.
 * Caso B: mismo escenario pero con UNA fila de datos en users → ensureSchema
 *         debe abortar con error explícito, NO eliminar nada y no tocar la ajena.
 * Caso C: base vacía → DDL directo (comportamiento original).
 *
 * Requiere que pg-mem implemente to_regclass/information_schema; si no las
 * implementa, el test informa de que solo se ejerció la ruta de degradación.
 */
import assert from 'node:assert/strict';
import pgMem from 'pg-mem';
import { createDb } from '../lib/db.js';

function newPool() {
  const memDb = pgMem.newDb();
  // pg-mem no implementa to_regclass; se registra una versión funcional que
  // consulta el catálogo interno de tablas (equivalente suficiente para
  // ejercer la ruta de introspección real de PostgreSQL).
  memDb.public.registerFunction({
    name: 'to_regclass',
    args: ['text'],
    returns: 'text',
    implementation: (qualifiedName) => {
      const short = String(qualifiedName || '').split('.').pop().replace(/^"|"$/g, '');
      const exists = [...memDb.public._tables].some((t) => t.name === short);
      return exists ? short : null;
    },
  });
  const pgAdapter = memDb.adapters.createPg();
  return new pgAdapter.Pool();
}

async function probe(pool, label) {
  try {
    const r = await pool.query(`SELECT to_regclass('public.users') AS reg`);
    console.log(`  sonda ${label}: to_regclass OK → ${JSON.stringify(r.rows)}`);
    return true;
  } catch (e) {
    console.log(`  sonda ${label}: to_regclass NO disponible (${e.message})`);
    return false;
  }
}

async function columnsOf(pool, table) {
  const r = await pool.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='${table}' ORDER BY column_name`,
  );
  return r.rows.map((row) => row.column_name);
}

async function tablesOf(pool) {
  const r = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name`,
  );
  return r.rows.map((row) => row.table_name);
}

// ─── Caso A: heredado vacío + tabla ajena → reconstrucción ────────────
console.log('Caso A: esquema heredado vacío (con tabla ajena con datos) → reconstrucción automática');
{
  const pool = newPool();
  const capable = await probe(pool, 'A');
  if (!capable) {
    console.log('  (pg-mem sin catálogo: caso A no ejecutable aquí, la ruta real es PostgreSQL)');
  } else {
    // Esquema heredado al estilo Flask/Alembic + metadato de migración.
    // (Sin PRIMARY KEY: pg-mem no depura el registro de nombres de índice tras
    // un DROP, y "users_pkey" colisionaría al recrear; PostgreSQL real sí lo
    // depura, así que la limitación es solo del emulador.)
    await pool.query(`CREATE TABLE users (
      id uuid NOT NULL, email varchar(254) NOT NULL, password_hash varchar(512) NOT NULL,
      status varchar(20) NOT NULL, adult_attested_at timestamptz, email_verified_at timestamptz,
      created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)`);
    await pool.query(`CREATE TABLE alembic_version (version_num varchar(32) NOT NULL)`);
    await pool.query(`INSERT INTO alembic_version (version_num) VALUES ('0003')`);
    await pool.query(`CREATE TABLE observations (id uuid NOT NULL, user_id uuid NOT NULL, code varchar(64) NOT NULL)`);
    // Tabla ajena con datos (tutorial de Neon): no debe tocarse nunca.
    await pool.query(`CREATE TABLE playing_with_neon (i int, s text)`);
    for (let i = 1; i <= 30; i += 1) {
      await pool.query(`INSERT INTO playing_with_neon (i, s) VALUES (${i}, 'fila ${i}')`);
    }

    await createDb(pool).ensureSchema();

    const usersCols = await columnsOf(pool, 'users');
    assert.ok(usersCols.includes('account_notice_version'), `users debe incluir account_notice_version: ${usersCols}`);
    const tables = await tablesOf(pool);
    for (const expected of ['users', 'auth_sessions', 'action_tokens', 'consent_events', 'user_profiles',
      'observations', 'health_conditions', 'cardiovascular_events', 'risk_calculations', 'audit_events']) {
      assert.ok(tables.includes(expected), `falta la tabla ${expected}: ${tables}`);
    }
    assert.ok(!tables.includes('alembic_version'), 'alembic_version debe desaparecer en la reconstrucción');
    assert.ok(tables.includes('playing_with_neon'), 'la tabla ajena playing_with_neon debe seguir existiendo');
    const pwn = await pool.query('SELECT count(*) AS n FROM playing_with_neon');
    assert.equal(Number(pwn.rows[0].n), 30, 'las 30 filas ajenas deben seguir intactas');
    console.log('  ok A — esquema reconstruido: 10 tablas correctas; playing_with_neon intacta (30 filas)');
  }
}

// ─── Caso B: heredado CON datos → aborto seguro ────────────────────────
console.log('Caso B: esquema heredado con datos → aborto sin eliminar nada');
{
  const pool = newPool();
  const capable = await probe(pool, 'B');
  if (!capable) {
    console.log('  (pg-mem sin catálogo: caso B no ejecutable aquí, la ruta real es PostgreSQL)');
  } else {
    await pool.query(`CREATE TABLE users (
      id uuid PRIMARY KEY, email varchar(254) NOT NULL, password_hash varchar(512) NOT NULL,
      status varchar(20) NOT NULL, adult_attested_at timestamptz, email_verified_at timestamptz,
      created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)`);
    await pool.query(`INSERT INTO users (id, email, password_hash, status, created_at, updated_at)
      VALUES ('11111111-1111-1111-1111-111111111111', 'real@ejemplo.co', 'hash', 'active', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`);
    await pool.query(`CREATE TABLE playing_with_neon (i int, s text)`);
    await pool.query(`INSERT INTO playing_with_neon (i, s) VALUES (1, 'fila 1')`);

    let threw = null;
    try {
      await createDb(pool).ensureSchema();
    } catch (e) {
      threw = e;
    }
    assert.ok(threw, 'ensureSchema debe fallar con datos presentes');
    assert.match(threw.message, /Esquema heredado incompatible y con datos/);
    const tables = await tablesOf(pool);
    assert.ok(tables.includes('users'), 'la tabla users no debe tocarse');
    const count = await pool.query('SELECT count(*) AS n FROM users');
    assert.equal(Number(count.rows[0].n), 1, 'la fila de datos debe seguir ahí');
    const pwn = await pool.query('SELECT count(*) AS n FROM playing_with_neon');
    assert.equal(Number(pwn.rows[0].n), 1, 'la tabla ajena tampoco debe tocarse');
    console.log('  ok B — abortó con error explícito y conservó users y playing_with_neon intactas');
  }
}

// ─── Caso C: base vacía → DDL directo ──────────────────────────────────
console.log('Caso C: base vacía → DDL directo (comportamiento original)');
{
  const pool = newPool();
  await createDb(pool).ensureSchema();
  const tables = await tablesOf(pool);
  assert.equal(tables.length, 10, `se esperaban 10 tablas, hay ${tables.length}: ${tables}`);
  const usersCols = await columnsOf(pool, 'users');
  assert.ok(usersCols.includes('account_notice_version'));
  console.log('  ok C — 10 tablas creadas con las columnas correctas');
}

console.log('\nTest de arranque autorecuperable completado.');
