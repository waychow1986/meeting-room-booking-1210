import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, device, makeRoom, bookingBody } from './helpers.js';

let ctx;
before(async () => { ctx = await setup(); });
after(async () => { await ctx.close(); });

test('健康检查', async () => {
  const res = await ctx.app.inject({ method: 'GET', url: '/healthz' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { status: 'ok' });
});

test('没有会议室时首页数据为空，默认今天（办公室时区）', async () => {
  const d = device(ctx.app);
  const r = await d.get('/api/schedule');
  assert.equal(r.status, 200);
  assert.equal(r.body.date, '2026-12-10');
  assert.equal(r.body.today, '2026-12-10');
  assert.equal(r.body.isPast, false);
  assert.deepEqual(r.body.now, { date: '2026-12-10', time: '14:10', minute: 850 });
  assert.deepEqual(r.body.rooms, []);
  assert.deepEqual(r.body.bookings, []);
});

test('首次请求下发设备 Cookie（HttpOnly、SameSite=Strict、10 年）', async () => {
  const res = await ctx.app.inject({ method: 'GET', url: '/api/rooms' });
  const c = [].concat(res.headers['set-cookie']).find((x) => x.startsWith('mr_device='));
  assert.match(c, /^mr_device=[0-9a-f]{32};/);
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Strict/);
  assert.match(c, /Max-Age=315360000/);
  assert.doesNotMatch(c, /Secure/);
  const https = await ctx.app.inject({ method: 'GET', url: '/api/rooms', headers: { 'x-forwarded-proto': 'https' } });
  assert.match([].concat(https.headers['set-cookie']).join(), /Secure/);
  const again = await ctx.app.inject({ method: 'GET', url: '/api/rooms', headers: { cookie: c.split(';')[0] } });
  assert.equal(again.headers['set-cookie'], undefined);
});

test('会议室按新增先后、预订按会议室与开始时间；mine/started/cancellable；切换日期', async () => {
  const a = await makeRoom(ctx.app, 'S-甲', 10);
  const b = await makeRoom(ctx.app, 'S-乙', 4);
  const me = device(ctx.app);
  const other = device(ctx.app);
  assert.equal((await me.post('/api/bookings', bookingBody(b.id, { date: '2026-12-10', start: '16:00', end: '17:30', topic: '规划评审', booker: '李娜' }))).status, 201);
  assert.equal((await other.post('/api/bookings', bookingBody(a.id, { date: '2026-12-10', start: '14:00', end: '15:00', topic: '复盘', booker: '王芳' }))).status, 201);
  assert.equal((await me.post('/api/bookings', bookingBody(a.id, { date: '2026-12-10', start: '14:00', end: '14:30', topic: 'x', booker: 'y' }))).status, 409);
  assert.equal((await me.post('/api/bookings', bookingBody(a.id, { date: '2026-12-11', start: '09:00', end: '10:00', topic: '明天的会', booker: '李娜' }))).status, 201);

  const r = await me.get('/api/schedule?date=2026-12-10');
  assert.deepEqual(r.body.rooms.slice(-2).map((x) => [x.name, x.capacity]), [['S-甲', 10], ['S-乙', 4]]);
  const bs = r.body.bookings.filter((x) => [a.id, b.id].includes(x.roomId));
  assert.equal(bs.length, 2);
  const [first, second] = bs;
  assert.equal(first.roomId, a.id);
  assert.equal(first.roomName, 'S-甲');
  assert.deepEqual([first.start, first.end, first.topic, first.booker, first.status], ['14:00', '15:00', '复盘', '王芳', 'active']);
  assert.deepEqual([first.mine, first.started, first.cancellable], [false, true, false]);
  assert.deepEqual([second.mine, second.started, second.cancellable], [true, false, true]);
  assert.match(second.createdAt, /^\d{4}-\d{2}-\d{2}T/);

  const r2 = await other.get('/api/schedule?date=2026-12-11');
  assert.equal(r2.body.isPast, false);
  const t = r2.body.bookings.find((x) => x.topic === '明天的会');
  assert.equal(t.mine, false);
  const past = await me.get('/api/schedule?date=2026-12-09');
  assert.equal(past.body.isPast, true);
  assert.equal(past.body.bookings.length, 0);
});

test('日期不合法', async () => {
  const d = device(ctx.app);
  for (const q of ['2026-02-30', 'abc', '1999-12-31']) {
    const r = await d.get('/api/schedule?date=' + q);
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'INVALID_DATE');
  }
});

test('lastBookerName：同设备记住最近一次成功的名字，失败不改变，其他设备为空', async () => {
  const room = await makeRoom(ctx.app, 'S-丙');
  const d = device(ctx.app);
  assert.equal((await d.get('/api/rooms')).body.lastBookerName, null);
  await d.post('/api/bookings', bookingBody(room.id, { booker: '张三' }));
  await d.post('/api/bookings', bookingBody(room.id, { booker: '李四' })); // 撞车，失败
  await d.post('/api/bookings', bookingBody(room.id, { booker: '王五', topic: '' })); // 缺项，失败
  const r = await d.get('/api/rooms');
  assert.equal(r.body.lastBookerName, '张三');
  assert.ok(r.body.rooms.some((x) => x.name === 'S-丙'));
  assert.match(r.body.serverTime, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal((await device(ctx.app).get('/api/rooms')).body.lastBookerName, null);
});

test('安全响应头', async () => {
  const res = await ctx.app.inject({ method: 'GET', url: '/api/rooms' });
  assert.match(res.headers['content-security-policy'], /default-src 'self'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['referrer-policy'], 'same-origin');
});

test('网页静态文件：四个页面可以打开，带安全头与 no-cache', async () => {
  for (const url of ['/', '/index.html', '/book.html', '/admin-login.html', '/admin.html', '/styles.css', '/js/common.js']) {
    const res = await ctx.app.inject({ method: 'GET', url });
    assert.equal(res.statusCode, 200, url);
    assert.equal(res.headers['cache-control'], 'no-cache', url);
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
  }
  const nf = await ctx.app.inject({ method: 'GET', url: '/nope.html' });
  assert.equal(nf.statusCode, 404);
  const api404 = await ctx.app.inject({ method: 'GET', url: '/api/nope' });
  assert.equal(api404.json().error.code, 'NOT_FOUND');
});
