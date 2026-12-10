// 集成测试公共部分：对 dev 环境真实 PostgreSQL 建独立 schema，用 app.inject() 调接口。
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import { loadConfig } from '../../src/config.js';
import { createPool, migrate } from '../../src/db.js';
import { createApp } from '../../src/app.js';

export const ADMIN_PW = 'it-admin-' + randomBytes(6).toString('hex');

export function dbConfig() {
  const cfg = loadConfig(process.env, { requireDb: true });
  return cfg;
}

/** 新建一个独立 schema；返回 schema 名与连接池（search_path 指向它）。 */
export async function createSchema() {
  const cfg = dbConfig();
  const schema = 'it_' + randomBytes(5).toString('hex');
  const admin = createPool(cfg.db);
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();
  return { cfg, schema };
}

export async function dropSchema(schema) {
  const pool = createPool(dbConfig().db);
  await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await pool.end();
}

/**
 * 在给定 schema 上启动一个应用实例。
 * opts.now：ISO 时刻（可变：ctx.setNow）；opts.adminPassword；opts.testClockToken。
 */
export async function startApp(schema, opts = {}) {
  const base = dbConfig();
  const logs = opts.logs ?? [];
  const stream = new Writable({ write(chunk, _enc, cb) { logs.push(chunk.toString()); cb(); } });
  let current = new Date(opts.now ?? '2026-12-10T14:10:00+08:00');
  const config = {
    ...base,
    adminPassword: 'adminPassword' in opts ? opts.adminPassword : ADMIN_PW,
    testClockToken: opts.testClockToken ?? null,
    timeZone: 'Asia/Shanghai',
    logLevel: 'info',
  };
  const pool = createPool(config.db, { schema });
  await migrate(pool);
  const app = await createApp({ config, pool, clock: () => current, logStream: stream });
  await app.ready();
  return {
    app, pool, logs, config,
    setNow(iso) { current = new Date(iso); },
    async close() { await app.close(); await pool.end(); },
  };
}

export async function setup(opts = {}) {
  const { schema } = await createSchema();
  const ctx = await startApp(schema, opts);
  ctx.schema = schema;
  const close = ctx.close;
  ctx.close = async () => { await close(); await dropSchema(schema); };
  return ctx;
}

function cookieHeader(jar) {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

function absorb(jar, res) {
  const raw = res.headers['set-cookie'];
  for (const line of [].concat(raw ?? [])) {
    const [pair] = line.split(';');
    const i = pair.indexOf('=');
    const k = pair.slice(0, i).trim();
    const v = pair.slice(i + 1).trim();
    if (v === '' || /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line)) delete jar[k]; else jar[k] = v;
  }
}

/** 一台“设备”：独立的 Cookie 罐。 */
export function device(app) {
  const jar = {};
  const call = async (method, url, body, headers = {}) => {
    const h = { ...headers };
    if (Object.keys(jar).length) h.cookie = cookieHeader(jar);
    const o = { method, url, headers: h };
    if (body !== undefined) { o.payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const res = await app.inject(o);
    absorb(jar, res);
    let json = null;
    try { json = res.body ? JSON.parse(res.body) : null; } catch { /* 非 JSON */ }
    return { status: res.statusCode, body: json, headers: res.headers, raw: res };
  };
  return {
    jar,
    get: (url, headers) => call('GET', url, undefined, headers),
    post: (url, body = {}, headers) => call('POST', url, body, headers),
    put: (url, body = {}, headers) => call('PUT', url, body, headers),
    del: (url, body = {}, headers) => call('DELETE', url, body, headers),
    async loginAdmin(pw = ADMIN_PW) { return call('POST', '/api/admin/session', { password: pw }); },
  };
}

/** 用管理员身份新建会议室，返回 room。 */
export async function makeRoom(app, name, capacity = 8) {
  const adm = device(app);
  const r = await adm.loginAdmin();
  if (r.status !== 204) throw new Error('admin login failed: ' + r.status);
  const res = await adm.post('/api/admin/rooms', { name, capacity });
  if (res.status !== 201) throw new Error('create room failed: ' + res.status + ' ' + JSON.stringify(res.body));
  return res.body.room;
}

export function bookingBody(roomId, over = {}) {
  return { roomId, date: '2026-12-11', start: '10:00', end: '11:00', topic: '周会', booker: '张三', ...over };
}
