// PostgreSQL 连接池与建表。
import { readFile } from 'node:fs/promises';
import pg from 'pg';

// DATE 按字符串返回（避免时区换算），BIGINT 按数字返回（id 远小于 2^53）。
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number.parseInt(v, 10));

const SCHEMA_RE = /^[a-z_][a-z0-9_]{0,62}$/;

export function createPool(db, { schema } = {}) {
  const ssl = db.sslMode === 'disable' ? false
    : db.sslMode === 'require' ? { rejectUnauthorized: false }
      : { rejectUnauthorized: true };
  if (schema && !SCHEMA_RE.test(schema)) throw new Error('schema 名不合法');
  const pool = new pg.Pool({
    host: db.host, port: db.port, database: db.database, user: db.user, password: db.password, ssl,
    max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  // 空闲连接出错（如数据库重启）时不让进程崩溃；下一次请求会重新连接。
  pool.on('error', () => {});
  return pool;
}

const LOCK_KEY = 4815162342;

export async function migrate(pool) {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    try {
      await client.query(sql);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}

/** 在一个事务里执行 fn(client)。 */
export async function tx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
