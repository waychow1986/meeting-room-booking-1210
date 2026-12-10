// AC6：两人几乎同时提交同一会议室同一时段，只有一个成功。
import { test, expect } from '@playwright/test';
import { newDevice, apiClient, createRoom, apiBook, schedule } from './helpers.js';

const NOW = '2103-06-20T09:05:00+08:00';
const DAY = '2103-06-21';

test('两台设备同时点“确认预订”：一个成功，另一个看到“刚刚被 X 订下了这个时段”（AC6）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const a = await newDevice(browser, testInfo, NOW);
    const b = await newDevice(browser, testInfo, NOW);
    const fill = async (page, topic, who) => {
      await page.goto(`/book.html?room=${r.room.id}&date=${DAY}&start=10:00`);
      await page.getByLabel('结束时间').selectOption('11:00');
      await page.getByLabel('会议主题').fill(topic);
      await page.getByLabel('预订人').fill(who);
    };
    await fill(a.page, '客户电话', '郑爽');
    await fill(b.page, '电话会议', '李娜');
    await Promise.all([
      a.page.getByRole('button', { name: '确认预订' }).click(),
      b.page.getByRole('button', { name: '确认预订' }).click(),
    ]);
    const outcome = async (page) => {
      const ok = page.getByRole('heading', { name: '预订成功' });
      const fail = page.getByRole('alert').first();
      await expect(ok.or(fail)).toBeVisible();
      return (await ok.isVisible()) ? 'ok' : 'fail';
    };
    const ra = await outcome(a.page);
    const rb = await outcome(b.page);
    expect([ra, rb].sort()).toEqual(['fail', 'ok']);
    const [winner, loser] = ra === 'ok' ? [{ who: '郑爽', topic: '客户电话' }, b.page] : [{ who: '李娜', topic: '电话会议' }, a.page];
    const alert = loser.getByRole('alert').first();
    await expect(alert).toHaveText(new RegExp(`^刚刚被 ${winner.who} 订下了这个时段`));
    await expect(alert).toContainText(`${winner.who} 订的「${winner.topic}」`);
    await expect(alert).toContainText('10:00–11:00');

    const day = (await schedule(a.page.request, DAY)).bookings.filter((x) => x.roomId === r.room.id);
    expect(day).toHaveLength(1);
    expect(day[0].booker).toBe(winner.who);
    await a.context.close();
    await b.context.close();
  } finally { await r.cleanup(); }
});

test('10 个并发请求只有一个成功，其余都指向成功的那条（AC6）', async ({ request }, testInfo) => {
  void request;
  const r = await createRoom(testInfo, { now: NOW });
  const clients = await Promise.all(Array.from({ length: 10 }, () => apiClient(testInfo, NOW)));
  try {
    const results = await Promise.all(clients.map((c, i) => apiBook(c, { roomId: r.room.id, date: DAY, start: '14:00', end: '15:30', topic: '会' + i, booker: '人' + i })));
    const ok = results.filter((x) => x.status === 201);
    expect(ok).toHaveLength(1);
    for (const x of results.filter((y) => y.status !== 201)) {
      expect(x.status).toBe(409);
      expect(x.body.error.conflicts.map((c) => c.id)).toEqual([ok[0].body.booking.id]);
    }
    const day = (await schedule(clients[0], DAY)).bookings.filter((x) => x.roomId === r.room.id);
    expect(day).toHaveLength(1);
  } finally {
    await Promise.all(clients.map((c) => c.dispose()));
    await r.cleanup();
  }
});
