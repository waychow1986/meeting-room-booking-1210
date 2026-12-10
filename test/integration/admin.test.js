import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, startApp, device, makeRoom, bookingBody, ADMIN_PW } from './helpers.js';

let ctx;
before(async () => { ctx = await setup({ now: '2026-12-10T14:10:00+08:00' }); });
after(async () => { await ctx.close(); });

async function liveRooms() {
  return (await ctx.pool.query('SELECT id, name, capacity FROM rooms WHERE deleted_at IS NULL ORDER BY id')).rows;
}

test('会话：口令不对 401；输对 204 下发会话 Cookie；同一浏览器再次进入不需口令；退出后失效（AC22）', async () => {
  const d = device(ctx.app);
  let s = await d.get('/api/admin/session');
  assert.deepEqual(s.body, { admin: false, configured: true, locked: false, retryAfterSeconds: 0 });
  const wrong = await d.loginAdmin('nope');
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.code, 'WRONG_PASSWORD');
  assert.equal(wrong.body.error.message, '口令不对，请重新输入');
  assert.equal(wrong.body.error.remainingAttempts, 4);
  const ok = await d.loginAdmin();
  assert.equal(ok.status, 204);
  const c = [].concat(ok.headers['set-cookie']).find((x) => x.startsWith('mr_admin='));
  assert.match(c, /^mr_admin=[0-9a-f]{64};/);
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Strict/);
  assert.doesNotMatch(c, /Max-Age|Expires/);
  const rows = (await ctx.pool.query('SELECT token_hash FROM admin_sessions')).rows.map((r) => r.token_hash);
  assert.ok(!rows.includes(d.jar.mr_admin), '令牌原值不落库');
  s = await d.get('/api/admin/session');
  assert.equal(s.body.admin, true);
  assert.equal((await d.get('/api/admin/rooms')).status, 200);

  // 模拟关闭浏览器：只带回持久的 mr_device
  const reopened = device(ctx.app);
  reopened.jar.mr_device = d.jar.mr_device;
  assert.equal((await reopened.get('/api/admin/session')).body.admin, false);
  assert.equal((await reopened.post('/api/admin/rooms', { name: 'X', capacity: 1 })).status, 401);

  const oldToken = d.jar.mr_admin;
  assert.equal((await d.del('/api/admin/session')).status, 204);
  assert.equal(d.jar.mr_admin, undefined);
  assert.equal((await d.get('/api/admin/session')).body.admin, false);
  // 旧会话直接请求维护也不成功
  const stale = device(ctx.app);
  stale.jar.mr_admin = oldToken;
  const before = await liveRooms();
  const r = await stale.post('/api/admin/rooms', { name: '旧会话', capacity: 3 });
  assert.equal(r.status, 401);
  assert.equal(r.body.error.code, 'NOT_ADMIN');
  assert.deepEqual(await liveRooms(), before);
});

test('非管理员直接请求增改删一律 401，数据不变（AC10）', async () => {
  const room = await makeRoom(ctx.app, 'A-非管理员', 6);
  const d = device(ctx.app);
  const before = await liveRooms();
  for (const [m, url, body] of [['get', '/api/admin/rooms'], ['post', '/api/admin/rooms', { name: 'Z', capacity: 2 }],
    ['put', `/api/admin/rooms/${room.id}`, { name: '改', capacity: 2 }], ['del', `/api/admin/rooms/${room.id}`, {}]]) {
    const r = await d[m](url, body);
    assert.equal(r.status, 401, `${m} ${url}`);
    assert.equal(r.body.error.code, 'NOT_ADMIN');
  }
  // 伪造的会话 Cookie
  d.jar.mr_admin = 'f'.repeat(64);
  assert.equal((await d.del(`/api/admin/rooms/${room.id}`)).status, 401);
  assert.deepEqual(await liveRooms(), before);
});

test('新增、修改：校验、重名、位置不变（AC9、AC19、AC21）', async () => {
  const adm = device(ctx.app);
  await adm.loginAdmin();
  const bad = [
    [{ name: '', capacity: 5 }, { name: 'REQUIRED' }],
    [{ name: '   ', capacity: 5 }, { name: 'REQUIRED' }],
    [{ name: '名'.repeat(21), capacity: 5 }, { name: 'TOO_LONG' }],
    [{ name: 'ok', capacity: 0 }, { capacity: 'INVALID_CAPACITY' }],
    [{ name: 'ok', capacity: 1000 }, { capacity: 'INVALID_CAPACITY' }],
    [{ name: 'ok', capacity: 1.5 }, { capacity: 'INVALID_CAPACITY' }],
    [{ name: 'ok', capacity: -1 }, { capacity: 'INVALID_CAPACITY' }],
    [{ name: 'ok', capacity: 'abc' }, { capacity: 'INVALID_CAPACITY' }],
  ];
  for (const [body, fields] of bad) {
    const r = await adm.post('/api/admin/rooms', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.body.error.code, 'VALIDATION_FAILED');
    assert.deepEqual(r.body.error.fields, fields);
  }
  const a = (await adm.post('/api/admin/rooms', { name: ' A-一号 ', capacity: 1 })).body.room;
  assert.deepEqual([a.name, a.capacity], ['A-一号', 1]);
  const b = (await adm.post('/api/admin/rooms', { name: 'A' + '名'.repeat(19), capacity: '999' })).body.room;
  assert.equal(b.capacity, 999);
  const dup = await adm.post('/api/admin/rooms', { name: 'A-一号  ', capacity: 3 });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'ROOM_NAME_TAKEN');
  const dupEdit = await adm.put(`/api/admin/rooms/${b.id}`, { name: 'A-一号', capacity: 3 });
  assert.equal(dupEdit.body.error.code, 'ROOM_NAME_TAKEN');
  assert.equal((await adm.put(`/api/admin/rooms/${b.id}`, { name: '名'.repeat(21), capacity: 3 })).status, 400);
  assert.equal((await adm.put('/api/admin/rooms/99999999', { name: 'x', capacity: 3 })).body.error.code, 'ROOM_NOT_FOUND');

  // 预订照常显示与撞车
  const u = device(ctx.app);
  assert.equal((await u.post('/api/bookings', bookingBody(a.id, { start: '10:00', end: '11:00' }))).status, 201);
  const edited = await adm.put(`/api/admin/rooms/${a.id}`, { name: 'A-一号改', capacity: 12 });
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.body.room, { id: a.id, name: 'A-一号改', capacity: 12 });
  const s = await u.get('/api/schedule?date=2026-12-11');
  const ids = s.body.rooms.map((x) => x.id);
  assert.ok(ids.indexOf(a.id) < ids.indexOf(b.id), '修改后位置不变');
  assert.equal(s.body.rooms.find((x) => x.id === a.id).name, 'A-一号改');
  assert.equal(s.body.bookings.find((x) => x.roomId === a.id).roomName, 'A-一号改');
  assert.equal((await u.post('/api/bookings', bookingBody(a.id, { start: '10:30', end: '11:30' }))).status, 409);
  // 改回同名（自己）可以
  assert.equal((await adm.put(`/api/admin/rooms/${a.id}`, { name: 'A-一号改', capacity: 13 })).status, 200);
});

test('删除：有未来预订不能删；进行中的不算；删除后不显示、不能订、可再用名称、历史保留（AC20）', async () => {
  const adm = device(ctx.app);
  await adm.loginAdmin();
  const room = (await adm.post('/api/admin/rooms', { name: 'A-删除', capacity: 4 })).body.room;
  const u = device(ctx.app);
  const ongoing = (await u.post('/api/bookings', bookingBody(room.id, { date: '2026-12-10', start: '14:00', end: '15:00' }))).body.booking;
  const f1 = (await u.post('/api/bookings', bookingBody(room.id, { date: '2026-12-10', start: '15:00', end: '15:30' }))).body.booking;
  const f2 = (await u.post('/api/bookings', bookingBody(room.id, { date: '2026-12-11' }))).body.booking;
  const list = await adm.get('/api/admin/rooms');
  assert.equal(list.body.rooms.find((x) => x.id === room.id).futureBookings, 2);
  const blocked = await adm.del(`/api/admin/rooms/${room.id}`);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.error.code, 'ROOM_HAS_FUTURE_BOOKINGS');
  assert.equal(blocked.body.error.futureBookings, 2);
  assert.equal(blocked.body.error.message, '还有 2 条未来预订，不能删除');
  await u.post(`/api/bookings/${f1.id}/cancel`);
  await u.post(`/api/bookings/${f2.id}/cancel`);
  assert.equal((await adm.get('/api/admin/rooms')).body.rooms.find((x) => x.id === room.id).futureBookings, 0);
  assert.equal((await adm.del(`/api/admin/rooms/${room.id}`)).status, 204);
  assert.ok(!(await adm.get('/api/admin/rooms')).body.rooms.some((x) => x.id === room.id));
  const s = await u.get('/api/schedule?date=2026-12-10');
  assert.ok(!s.body.rooms.some((x) => x.id === room.id));
  assert.ok(!s.body.bookings.some((x) => x.id === ongoing.id));
  const nb = await u.post('/api/bookings', bookingBody(room.id, { date: '2026-12-12' }));
  assert.equal(nb.body.error.code, 'ROOM_NOT_FOUND');
  assert.equal((await adm.del(`/api/admin/rooms/${room.id}`)).status, 404);
  const hist = await ctx.pool.query('SELECT status FROM bookings WHERE room_id = $1 ORDER BY id', [room.id]);
  assert.deepEqual(hist.rows.map((r) => r.status), ['active', 'cancelled', 'cancelled']);
  assert.equal((await adm.post('/api/admin/rooms', { name: 'A-删除', capacity: 4 })).status, 201, '已删除的名称可以再用');
});

test('并发：删除会议室与预订不会留下已删除会议室上的未来预订', async () => {
  const adm = device(ctx.app);
  await adm.loginAdmin();
  for (let i = 0; i < 5; i++) {
    const room = (await adm.post('/api/admin/rooms', { name: `A-并发删${i}`, capacity: 4 })).body.room;
    const [del, bk] = await Promise.all([
      adm.del(`/api/admin/rooms/${room.id}`),
      device(ctx.app).post('/api/bookings', bookingBody(room.id, { date: '2026-12-20' })),
    ]);
    const r = (await ctx.pool.query("SELECT deleted_at IS NOT NULL AS deleted, (SELECT count(*)::int FROM bookings WHERE room_id=$1 AND status='active') AS n FROM rooms WHERE id=$1", [room.id])).rows[0];
    assert.ok(!(r.deleted && r.n > 0), `删除=${del.status} 预订=${bk.status}`);
  }
});

test('连续输错 5 次暂停 5 分钟；暂停中口令正确也 429；其他设备不受影响；5 分钟后可进入（AC23）', async () => {
  const d = device(ctx.app);
  for (let i = 1; i <= 4; i++) {
    const r = await d.loginAdmin('bad' + i);
    assert.equal(r.status, 401);
    assert.equal(r.body.error.remainingAttempts, 5 - i);
  }
  const fifth = await d.loginAdmin('bad5');
  assert.equal(fifth.status, 429);
  assert.equal(fifth.body.error.code, 'LOCKED');
  assert.equal(fifth.body.error.message, '连续输错 5 次，请 5 分钟后再试');
  assert.equal(fifth.body.error.retryAfterSeconds, 300);
  const right = await d.loginAdmin(ADMIN_PW);
  assert.equal(right.status, 429);
  const st = await d.get('/api/admin/session');
  assert.equal(st.body.locked, true);
  assert.equal(st.body.admin, false);
  assert.ok(st.body.retryAfterSeconds > 0 && st.body.retryAfterSeconds <= 300);
  assert.equal((await device(ctx.app).loginAdmin()).status, 204, '其他设备不受影响');

  ctx.setNow('2026-12-10T14:14:59+08:00');
  assert.equal((await d.loginAdmin(ADMIN_PW)).status, 429);
  ctx.setNow('2026-12-10T14:15:01+08:00');
  assert.equal((await d.get('/api/admin/session')).body.locked, false);
  assert.equal((await d.loginAdmin('bad6')).body.error.remainingAttempts, 4, '暂停结束后次数清零');
  assert.equal((await d.loginAdmin(ADMIN_PW)).status, 204);
  ctx.setNow('2026-12-10T14:10:00+08:00');
});

test('输对后错误次数重新计算', async () => {
  const d = device(ctx.app);
  for (let i = 0; i < 4; i++) await d.loginAdmin('x');
  assert.equal((await d.loginAdmin()).status, 204);
  assert.equal((await d.loginAdmin('x')).body.error.remainingAttempts, 4);
});

test('没有设定管理员口令时任何人都不能进入管理（A-9）', async () => {
  const other = await startApp(ctx.schema, { adminPassword: null });
  try {
    const d = device(other.app);
    assert.equal((await d.get('/api/admin/session')).body.configured, false);
    const r = await d.loginAdmin('');
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, 'ADMIN_NOT_CONFIGURED');
    assert.equal((await d.loginAdmin('anything')).status, 503);
  } finally { await other.close(); }
});
