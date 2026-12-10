// AC7、AC8、AC18、FR-018：取消自己订的预订。
import { test, expect } from '@playwright/test';
import { newDevice, createRoom, apiBook, schedule, dateLabel } from './helpers.js';

const NOW = '2104-09-03T14:10:00+08:00';
const TODAY = '2104-09-03';
const DAY = '2104-09-04';

const inRoom = (data, roomId) => data.bookings.filter((b) => b.roomId === roomId);

test('本设备取消后格恢复空着，别人可以重新预订；重复取消不成功（AC7、FR-018）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const me = await newDevice(browser, testInfo, NOW);
    const b = (await apiBook(me.page.request, { roomId: r.room.id, date: DAY, start: '16:00', end: '17:30', topic: '规划评审', booker: '李娜' })).body.booking;
    await me.page.goto(`/?date=${DAY}`);
    await me.page.getByRole('button', { name: '规划评审，李娜，16:00–17:30，我订的', exact: true }).click();
    const dlg = me.page.getByRole('dialog', { name: '规划评审' });
    await expect(dlg).toContainText(r.room.name);
    await expect(dlg).toContainText(`${dateLabel(DAY)} 16:00–17:30`);
    await expect(dlg).toContainText('本设备订的');
    await dlg.getByRole('button', { name: '取消这条预订' }).click();
    const confirm = me.page.getByRole('dialog', { name: '确定取消这条预订？' });
    await expect(confirm).toContainText('取消后不能撤回');
    await confirm.getByRole('button', { name: '不取消' }).click();
    await expect(me.page.getByRole('dialog', { name: '规划评审' })).toBeVisible();
    await me.page.getByRole('button', { name: '取消这条预订' }).click();
    await me.page.getByRole('button', { name: '确定取消' }).click();
    await expect(me.page.getByRole('status').filter({ hasText: '已取消，该时段恢复为空着' })).toBeVisible();
    await expect(me.page.getByRole('button', { name: /^规划评审，/ })).toHaveCount(0);
    await expect(me.page.getByRole('button', { name: `预订 ${r.room.name} 16:00` })).toBeVisible();

    const again = await me.page.request.post(`/api/bookings/${b.id}/cancel`, { data: {} });
    expect(again.status()).toBe(409);
    expect((await again.json()).error.code).toBe('ALREADY_CANCELLED');

    const other = await newDevice(browser, testInfo, NOW);
    expect((await apiBook(other.page.request, { roomId: r.room.id, date: DAY, start: '16:00', end: '17:30' })).status).toBe(201);
    await other.context.close();
    await me.context.close();
  } finally { await r.cleanup(); }
});

test('不是本设备订的：没有取消操作并说明原因，直接请求也不成功（AC8）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const me = await newDevice(browser, testInfo, NOW);
    const b = (await apiBook(me.page.request, { roomId: r.room.id, date: DAY, start: '10:00', end: '11:00', topic: '面试', booker: '刘洋' })).body.booking;

    const other = await newDevice(browser, testInfo, NOW);
    await other.page.goto(`/?date=${DAY}`);
    await other.page.getByRole('button', { name: '面试，刘洋，10:00–11:00', exact: true }).click();
    const dlg = other.page.getByRole('dialog', { name: '面试' });
    await expect(dlg).toContainText('这条预订不是在本设备上订的，不能在这里取消');
    await expect(dlg).toContainText('需要用这个时段请直接联系 刘洋');
    await expect(dlg.getByRole('button', { name: '取消这条预订' })).toHaveCount(0);
    const res = await other.page.request.post(`/api/bookings/${b.id}/cancel`, { data: {} });
    expect(res.status()).toBe(403);
    expect((await res.json()).error.code).toBe('NOT_OWN_DEVICE');
    expect(inRoom(await schedule(other.page.request, DAY), r.room.id).map((x) => x.status)).toEqual(['active']);

    // 清除浏览器数据后不再是“本设备订的”
    await me.context.clearCookies();
    await me.page.goto(`/?date=${DAY}`);
    await me.page.getByRole('button', { name: '面试，刘洋，10:00–11:00', exact: true }).click();
    await expect(me.page.getByRole('dialog', { name: '面试' })).toContainText('不是在本设备上订的');
    expect((await me.page.request.post(`/api/bookings/${b.id}/cancel`, { data: {} })).status()).toBe(403);
    await other.context.close();
    await me.context.close();
  } finally { await r.cleanup(); }
});

test('本设备订的但已经开始：没有取消操作，直接请求也不成功（AC18）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const me = await newDevice(browser, testInfo, NOW);
    const b = (await apiBook(me.page.request, { roomId: r.room.id, date: TODAY, start: '14:00', end: '15:00', topic: '设计评审', booker: '李娜' })).body.booking;
    expect(b.started).toBe(true);
    await me.page.goto('/');
    await me.page.getByRole('button', { name: '设计评审，李娜，14:00–15:00，我订的', exact: true }).click();
    const dlg = me.page.getByRole('dialog', { name: '设计评审' });
    await expect(dlg).toContainText('这条预订已经开始，不能取消');
    await expect(dlg.getByRole('button', { name: '取消这条预订' })).toHaveCount(0);
    const res = await me.page.request.post(`/api/bookings/${b.id}/cancel`, { data: {} });
    expect(res.status()).toBe(409);
    expect((await res.json()).error.code).toBe('BOOKING_STARTED');
    expect(inRoom(await schedule(me.page.request, TODAY), r.room.id)).toHaveLength(1);
    await me.context.close();
  } finally { await r.cleanup(); }
});
