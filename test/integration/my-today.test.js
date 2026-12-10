// 首页“我今天的预订”：GET /api/schedule 的 myToday 字段（编码计划 2.1、5.2）。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, device, makeRoom, bookingBody } from './helpers.js';

const TODAY = '2026-12-10';
const at = (hhmm) => `${TODAY}T${hhmm}:00+08:00`;

let ctx;
const logs = [];
before(async () => { ctx = await setup({ logs, now: at('08:00') }); });
after(async () => { await ctx.close(); });

async function book(dev, roomId, over) {
  const r = await dev.post('/api/bookings', bookingBody(roomId, { date: TODAY, ...over }));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.booking;
}
const pick = (list) => list.map((b) => [b.roomName, b.start, b.end, b.topic, b.started]);

test('列出本设备今天还没结束的有效预订，按开始时间、再按会议室顺序；不列出其他设备、其他日期、已取消、已结束的', async () => {
  ctx.setNow(at('08:00'));
  const a = await makeRoom(ctx.app, 'MT-甲', 6);
  const b = await makeRoom(ctx.app, 'MT-乙', 6);
  const me = device(ctx.app);
  const other = device(ctx.app);
  await book(me, b.id, { start: '11:00', end: '12:00', topic: '乙会', booker: '李娜' });
  await book(me, a.id, { start: '11:00', end: '11:30', topic: '甲会', booker: '李娜' });
  await book(me, a.id, { start: '09:00', end: '09:30', topic: '刚好结束', booker: '李娜' });
  await book(me, b.id, { start: '09:30', end: '10:30', topic: '进行中', booker: '李娜' });
  await book(me, a.id, { start: '10:00', end: '10:30', topic: '开始等于现在', booker: '李娜' });
  await book(me, a.id, { date: '2026-12-11', start: '09:00', end: '10:00', topic: '明天的', booker: '李娜' });
  const cancelled = await book(me, a.id, { start: '15:00', end: '16:00', topic: '取消的', booker: '李娜' });
  assert.equal((await me.post(`/api/bookings/${cancelled.id}/cancel`)).status, 200);
  await book(other, a.id, { start: '13:00', end: '14:00', topic: '别的设备', booker: '李娜' });

  ctx.setNow(at('09:30'));
  let r = await me.get('/api/schedule');
  assert.equal(r.status, 200);
  assert.deepEqual(pick(r.body.myToday), [
    ['MT-乙', '09:30', '10:30', '进行中', true],
    ['MT-甲', '10:00', '10:30', '开始等于现在', false],
    ['MT-甲', '11:00', '11:30', '甲会', false],
    ['MT-乙', '11:00', '12:00', '乙会', false],
  ]);
  for (const x of r.body.myToday) {
    assert.equal(x.mine, true);
    assert.equal(x.date, TODAY);
    assert.equal(x.status, 'active');
    assert.equal(x.device_hash, undefined);
    assert.ok(r.body.bookings.some((y) => y.id === x.id), '每条都在同一响应的今天日程里');
  }

  ctx.setNow(at('10:00'));
  r = await me.get('/api/schedule');
  assert.deepEqual(pick(r.body.myToday).slice(0, 2), [
    ['MT-乙', '09:30', '10:30', '进行中', true],
    ['MT-甲', '10:00', '10:30', '开始等于现在', true],
  ]);

  ctx.setNow(at('10:30'));
  r = await me.get('/api/schedule');
  assert.deepEqual(r.body.myToday.map((x) => x.topic), ['甲会', '乙会'], '结束时间等于现在的不再列出');

  const o = await other.get('/api/schedule');
  assert.deepEqual(o.body.myToday.map((x) => x.topic), ['别的设备']);
});

test('与查看的日期无关：看明天、昨天时 myToday 仍是今天的；date 为所请求日期', async () => {
  ctx.setNow(at('08:00'));
  const a = await makeRoom(ctx.app, 'MT-丙', 4);
  const me = device(ctx.app);
  await book(me, a.id, { start: '17:00', end: '18:00', topic: '丙会', booker: '王芳' });
  const base = (await me.get('/api/schedule')).body.myToday;
  assert.deepEqual(base.map((x) => x.topic), ['丙会']);
  for (const d of ['2026-12-11', '2026-12-09']) {
    const r = await me.get('/api/schedule?date=' + d);
    assert.equal(r.body.date, d);
    assert.equal(r.body.today, TODAY);
    assert.deepEqual(r.body.myToday, base);
  }
});

test('会议室改名后显示新名；会议室删除后不列出', async () => {
  ctx.setNow(at('08:00'));
  const a = await makeRoom(ctx.app, 'MT-丁', 4);
  const me = device(ctx.app);
  await book(me, a.id, { start: '08:00', end: '09:00', topic: '丁会', booker: '王芳' });
  const adm = device(ctx.app);
  await adm.loginAdmin();
  assert.equal((await adm.put(`/api/admin/rooms/${a.id}`, { name: 'MT-丁2', capacity: 4 })).status, 200);
  let r = await me.get('/api/schedule');
  assert.deepEqual(pick(r.body.myToday), [['MT-丁2', '08:00', '09:00', '丁会', true]]);
  // 只有进行中的预订时可以删除会议室
  assert.equal((await adm.del(`/api/admin/rooms/${a.id}`)).status, 204);
  r = await me.get('/api/schedule');
  assert.deepEqual(r.body.myToday, []);
});

test('没有时为空数组（新设备、没有 Cookie）', async () => {
  const res = await ctx.app.inject({ method: 'GET', url: '/api/schedule' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().myToday, []);
  const d = device(ctx.app);
  assert.deepEqual((await d.get('/api/schedule?date=2026-12-12')).body.myToday, []);
});

test('日志不含主题、预订人与设备 Cookie', async () => {
  ctx.setNow(at('08:00'));
  const TOPIC = '机密-' + Math.random().toString(36).slice(2);
  const BOOKER = '人' + Math.random().toString(36).slice(2, 8);
  const a = await makeRoom(ctx.app, 'MT-戊', 4);
  const me = device(ctx.app);
  await book(me, a.id, { start: '18:00', end: '19:00', topic: TOPIC, booker: BOOKER });
  const r = await me.get('/api/schedule?date=2026-12-11');
  assert.equal(r.body.myToday[0].topic, TOPIC);
  const all = logs.join('');
  assert.ok(!all.includes(TOPIC));
  assert.ok(!all.includes(BOOKER));
  assert.ok(!all.includes(me.jar.mr_device));
});
