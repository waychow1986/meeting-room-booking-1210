import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, device, makeRoom, bookingBody } from './helpers.js';

let ctx;
before(async () => { ctx = await setup({ now: '2026-12-10T14:10:00+08:00' }); });
after(async () => { await ctx.close(); });

async function activeBookings(roomId) {
  const r = await ctx.pool.query("SELECT * FROM bookings WHERE room_id=$1 AND status='active' ORDER BY start_min", [roomId]);
  return r.rows;
}

test('预订成功返回 201 与 Booking（mine）', async () => {
  const room = await makeRoom(ctx.app, 'B-成功');
  const d = device(ctx.app);
  const r = await d.post('/api/bookings', bookingBody(room.id, { topic: ' 周会 ', booker: ' 张三 ' }));
  assert.equal(r.status, 201);
  const b = r.body.booking;
  assert.deepEqual({ roomId: b.roomId, roomName: b.roomName, date: b.date, start: b.start, end: b.end, topic: b.topic, booker: b.booker, status: b.status, mine: b.mine, started: b.started, cancellable: b.cancellable },
    { roomId: room.id, roomName: 'B-成功', date: '2026-12-11', start: '10:00', end: '11:00', topic: '周会', booker: '张三', status: 'active', mine: true, started: false, cancellable: true });
  const rows = await activeBookings(room.id);
  assert.equal(rows.length, 1);
  assert.match(rows[0].device_hash, /^[0-9a-f]{64}$/);
  assert.ok(!Object.values(d.jar).includes(rows[0].device_hash), '原值不落库');
});

test('缺项、超长、时间格边界、结束不晚于开始：400 且不产生预订', async () => {
  const room = await makeRoom(ctx.app, 'B-校验');
  const d = device(ctx.app);
  const cases = [
    [{ topic: '', booker: '  ' }, { topic: 'REQUIRED', booker: 'REQUIRED' }],
    [{ topic: '字'.repeat(51) }, { topic: 'TOO_LONG' }],
    [{ booker: '名'.repeat(21) }, { booker: 'TOO_LONG' }],
    [{ start: '09:15' }, { start: 'INVALID_TIME' }],
    [{ start: '07:30' }, { start: 'INVALID_TIME' }],
    [{ start: '19:30', end: '20:30' }, { end: 'INVALID_TIME' }],
    [{ start: '15:00', end: '15:00' }, { end: 'END_NOT_AFTER_START' }],
    [{ start: '15:00', end: '14:00' }, { end: 'END_NOT_AFTER_START' }],
    [{ date: '2026-02-30' }, { date: 'INVALID_DATE' }],
    [{ roomId: 'x' }, { roomId: 'INVALID' }],
  ];
  for (const [over, fields] of cases) {
    const r = await d.post('/api/bookings', bookingBody(room.id, over));
    assert.equal(r.status, 400, JSON.stringify(over));
    assert.equal(r.body.error.code, 'VALIDATION_FAILED');
    assert.deepEqual(r.body.error.fields, fields);
  }
  const miss = await d.post('/api/bookings', bookingBody(room.id, { topic: '', booker: '' }));
  assert.match(miss.body.error.message, /^还缺少：会议主题、预订人/);
  assert.equal((await activeBookings(room.id)).length, 0);
  assert.equal((await d.post('/api/bookings', bookingBody(room.id, { topic: '字'.repeat(50), booker: '名'.repeat(20) }))).status, 201);
});

test('已过去的格（AC13）：14:10 时 14:00 可订、13:30 不可订；过去日期不可订', async () => {
  const room = await makeRoom(ctx.app, 'B-过去');
  const d = device(ctx.app);
  const past = await d.post('/api/bookings', bookingBody(room.id, { date: '2026-12-10', start: '13:30', end: '14:00' }));
  assert.equal(past.status, 400);
  assert.equal(past.body.error.code, 'SLOT_PAST');
  assert.match(past.body.error.message, /已经过去/);
  const y = await d.post('/api/bookings', bookingBody(room.id, { date: '2026-12-09', start: '19:00', end: '19:30' }));
  assert.equal(y.body.error.code, 'SLOT_PAST');
  const ok = await d.post('/api/bookings', bookingBody(room.id, { date: '2026-12-10', start: '14:00', end: '15:00' }));
  assert.equal(ok.status, 201);
  assert.equal(ok.body.booking.started, true);
  assert.equal(ok.body.booking.cancellable, false);
});

test('全天 08:00–20:00 一次订下（AC14）', async () => {
  const room = await makeRoom(ctx.app, 'B-全天');
  const r = await device(ctx.app).post('/api/bookings', bookingBody(room.id, { date: '2026-12-12', start: '08:00', end: '20:00' }));
  assert.equal(r.status, 201);
});

test('撞车：列出全部重叠预订；首尾相接不算；不同会议室互不影响（AC5、AC15）', async () => {
  const room = await makeRoom(ctx.app, 'B-撞车');
  const room2 = await makeRoom(ctx.app, 'B-撞车2');
  const a = device(ctx.app);
  const b = device(ctx.app);
  assert.equal((await a.post('/api/bookings', bookingBody(room.id, { start: '15:00', end: '15:30', topic: '一', booker: '甲' }))).status, 201);
  assert.equal((await a.post('/api/bookings', bookingBody(room.id, { start: '16:00', end: '16:30', topic: '二', booker: '乙' }))).status, 201);
  const r = await b.post('/api/bookings', bookingBody(room.id, { start: '14:30', end: '16:30', booker: '丙' }));
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'BOOKING_CONFLICT');
  assert.match(r.body.error.message, /和已有的预订撞了/);
  assert.deepEqual(r.body.error.conflicts.map((c) => [c.booker, c.topic, c.start, c.end, c.roomName, c.date, c.mine]),
    [['甲', '一', '15:00', '15:30', 'B-撞车', '2026-12-11', false], ['乙', '二', '16:00', '16:30', 'B-撞车', '2026-12-11', false]]);
  assert.equal((await b.post('/api/bookings', bookingBody(room.id, { start: '15:30', end: '16:00' }))).status, 201, '首尾相接');
  assert.equal((await b.post('/api/bookings', bookingBody(room2.id, { start: '15:00', end: '16:30' }))).status, 201, '不同会议室');
  assert.equal((await activeBookings(room.id)).length, 3);
});

test('并发：20 个请求同一会议室同一时段恰好 1 个成功（AC6）', async () => {
  const room = await makeRoom(ctx.app, 'B-并发');
  const devs = Array.from({ length: 20 }, () => device(ctx.app));
  const results = await Promise.all(devs.map((d, i) => d.post('/api/bookings', bookingBody(room.id, { start: '10:00', end: '11:30', booker: '人' + i, topic: '会' + i }))));
  const okd = results.filter((r) => r.status === 201);
  assert.equal(okd.length, 1);
  const winner = okd[0].body.booking;
  for (const r of results.filter((x) => x.status !== 201)) {
    assert.equal(r.status, 409);
    assert.equal(r.body.error.conflicts[0].id, winner.id);
    assert.equal(r.body.error.conflicts[0].booker, winner.booker);
  }
  // 交错重叠的并发同样只留下不重叠的预订
  const spans = [['09:00', '10:30'], ['09:30', '12:00'], ['11:00', '12:30'], ['08:00', '09:30'], ['11:30', '13:00']];
  await Promise.all(spans.map(([s, e]) => device(ctx.app).post('/api/bookings', bookingBody(room.id, { start: s, end: e }))));
  const rows = await activeBookings(room.id);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].end_min <= rows[i].start_min, '不存在重叠');
});

test('取消：本设备、未开始才可以；重复取消、他人、已开始（AC7、AC8、AC18）', async () => {
  const room = await makeRoom(ctx.app, 'B-取消');
  const me = device(ctx.app);
  const other = device(ctx.app);
  const b = (await me.post('/api/bookings', bookingBody(room.id, { start: '10:00', end: '11:00' }))).body.booking;

  const no = await other.post(`/api/bookings/${b.id}/cancel`);
  assert.equal(no.status, 403);
  assert.equal(no.body.error.code, 'NOT_OWN_DEVICE');
  assert.equal(no.body.error.message, '这条预订不是在本设备上订的，不能在这里取消');
  assert.equal((await activeBookings(room.id)).length, 1);

  const ok = await me.post(`/api/bookings/${b.id}/cancel`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.booking.status, 'cancelled');
  assert.equal((await activeBookings(room.id)).length, 0);
  const row = (await ctx.pool.query('SELECT status, cancelled_at FROM bookings WHERE id=$1', [b.id])).rows[0];
  assert.equal(row.status, 'cancelled');
  assert.ok(row.cancelled_at);
  const again = await me.post(`/api/bookings/${b.id}/cancel`);
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'ALREADY_CANCELLED');
  // 恢复空着，别人可以订
  assert.equal((await other.post('/api/bookings', bookingBody(room.id, { start: '10:00', end: '11:00' }))).status, 201);
  const sched = await other.get('/api/schedule?date=2026-12-11');
  assert.equal(sched.body.bookings.filter((x) => x.roomId === room.id).length, 1);

  // 已开始的不能取消
  const s = (await me.post('/api/bookings', bookingBody(room.id, { date: '2026-12-10', start: '14:00', end: '14:30' }))).body.booking;
  const started = await me.post(`/api/bookings/${s.id}/cancel`);
  assert.equal(started.status, 409);
  assert.equal(started.body.error.code, 'BOOKING_STARTED');
  assert.equal(started.body.error.message, '这条预订已经开始，不能取消');

  // 清除 Cookie 后是新设备
  const b2 = (await me.post('/api/bookings', bookingBody(room.id, { start: '16:00', end: '17:00' }))).body.booking;
  for (const k of Object.keys(me.jar)) delete me.jar[k];
  assert.equal((await me.post(`/api/bookings/${b2.id}/cancel`)).status, 403);

  for (const id of ['999999999', 'abc']) {
    const nf = await me.post(`/api/bookings/${id}/cancel`);
    assert.equal(nf.status, 404);
    assert.equal(nf.body.error.code, 'BOOKING_NOT_FOUND');
  }
});

test('写操作只接受 JSON（415）', async () => {
  const res = await ctx.app.inject({ method: 'POST', url: '/api/bookings', payload: 'a=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(res.statusCode, 415);
  assert.equal(res.json().error.code, 'UNSUPPORTED_MEDIA_TYPE');
  const bad = await ctx.app.inject({ method: 'POST', url: '/api/bookings', payload: '{oops', headers: { 'content-type': 'application/json' } });
  assert.equal(bad.statusCode, 400);
  assert.ok(bad.json().error.message);
  assert.doesNotMatch(bad.json().error.message, /JSON|Unexpected|position/);
});

test('不存在的会议室（ROOM_NOT_FOUND）', async () => {
  const r = await device(ctx.app).post('/api/bookings', bookingBody(987654321));
  assert.equal(r.status, 404);
  assert.equal(r.body.error.code, 'ROOM_NOT_FOUND');
  assert.equal(r.body.error.message, '这间会议室已不存在，不能预订');
});
