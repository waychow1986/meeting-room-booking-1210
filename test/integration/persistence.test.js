import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createSchema, dropSchema, startApp, device, makeRoom, bookingBody } from './helpers.js';

let schema;
after(async () => { if (schema) await dropSchema(schema); });

test('重启后会议室、预订、已取消状态、撞车判断与本设备取消都不变（AC11）', async () => {
  ({ schema } = await createSchema());
  const first = await startApp(schema);
  const me = device(first.app);
  const r1 = await makeRoom(first.app, 'P-一', 6);
  const r2 = await makeRoom(first.app, 'P-二', 10);
  const keep = (await me.post('/api/bookings', bookingBody(r1.id, { start: '10:00', end: '11:00', topic: '保留', booker: '甲' }))).body.booking;
  const gone = (await me.post('/api/bookings', bookingBody(r2.id, { start: '13:00', end: '14:00', topic: '取消的', booker: '乙' }))).body.booking;
  await me.post(`/api/bookings/${gone.id}/cancel`);
  const before = (await me.get('/api/schedule?date=2026-12-11')).body;
  await first.close();

  const second = await startApp(schema);
  try {
    const me2 = device(second.app);
    me2.jar.mr_device = me.jar.mr_device;
    const after = (await me2.get('/api/schedule?date=2026-12-11')).body;
    assert.deepEqual(after.rooms, before.rooms);
    assert.deepEqual(after.bookings, before.bookings);
    const row = (await second.pool.query('SELECT status FROM bookings WHERE id=$1', [gone.id])).rows[0];
    assert.equal(row.status, 'cancelled');
    const clash = await device(second.app).post('/api/bookings', bookingBody(r1.id, { start: '10:30', end: '11:30' }));
    assert.equal(clash.status, 409);
    assert.equal(clash.body.error.conflicts[0].id, keep.id);
    assert.equal((await me2.post(`/api/bookings/${keep.id}/cancel`)).status, 200);
  } finally {
    await second.close();
  }
});
