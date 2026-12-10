import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { createApp } from '../../src/app.js';
import { setup, device, bookingBody, ADMIN_PW } from './helpers.js';

let ctx;
const logs = [];
const stream = new Writable({ write(chunk, _enc, cb) { logs.push(chunk.toString()); cb(); } });
before(async () => { ctx = await setup({ logs }); });
after(async () => { await ctx.close(); });

test('日志不含口令、主题、预订人；JSON 行带文字 level；出错提示不含内部细节（AC24）', async () => {
  const TOPIC = '机密主题-' + Math.random().toString(36).slice(2);
  const BOOKER = '人名' + Math.random().toString(36).slice(2, 8);
  const ROOM = 'L-' + Math.random().toString(36).slice(2, 8);
  const adm = device(ctx.app);
  await adm.loginAdmin('wrong-' + ADMIN_PW);
  await adm.loginAdmin();
  const room = (await adm.post('/api/admin/rooms', { name: ROOM, capacity: 5 })).body.room;
  await adm.post('/api/admin/rooms', { name: ROOM, capacity: 5 });
  const u = device(ctx.app);
  const b = (await u.post('/api/bookings', bookingBody(room.id, { topic: TOPIC, booker: BOOKER }))).body.booking;
  const clash = await u.post('/api/bookings', bookingBody(room.id, { topic: TOPIC, booker: BOOKER }));
  await u.post(`/api/bookings/${b.id}/cancel`);
  // 数据库出错（错误消息里带着客户内容）时：500、日志为 error 级别，但不记录错误消息
  const failingPool = {
    query: async () => { const e = new Error(`detail: (topic)=(${TOPIC}) ${BOOKER}`); e.code = '23514'; throw e; },
    connect: async () => { const e = new Error(`detail: ${TOPIC}`); e.code = '57P01'; throw e; },
  };
  const broken = await createApp({ config: ctx.config, pool: failingPool, clock: () => new Date(), logStream: stream });
  const res = await broken.inject({ method: 'POST', url: '/api/bookings', payload: JSON.stringify(bookingBody(room.id, { date: '2099-01-01', topic: TOPIC, booker: BOOKER })), headers: { 'content-type': 'application/json' } });
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.json(), { error: { code: 'INTERNAL', message: '服务暂时出错，请稍后再试' } });
  assert.equal((await broken.inject({ method: 'GET', url: '/healthz' })).statusCode, 503);
  await broken.close();
  const errorLines = logs.join('').trim().split('\n').map((l) => JSON.parse(l)).filter((o) => o.level === 'error');
  assert.ok(errorLines.length >= 2, '出错时写 error 日志');
  assert.ok(errorLines.some((o) => o.err?.code === '23514' || o.err?.code === '57P01'), '记录 SQLSTATE');

  const all = logs.join('');
  for (const secret of [ADMIN_PW, TOPIC, BOOKER]) assert.ok(!all.includes(secret), '日志中出现了客户内容或口令');
  for (const line of logs.join('').trim().split('\n')) {
    const o = JSON.parse(line);
    assert.match(o.level, /^(trace|debug|info|warn|error|fatal)$/);
  }
  for (const m of [clash.body.error.message]) assert.doesNotMatch(m, /SQL|Error|at |constraint/i);
});
