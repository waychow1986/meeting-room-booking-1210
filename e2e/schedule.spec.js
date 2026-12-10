// AC1、AC2、AC21、FR-003、FR-028：首页查看与切换日期。
import { test, expect } from '@playwright/test';
import { newDevice, apiClient, createRoom, apiBook, expectedNow, dateLabel, uniqueName, schedule } from './helpers.js';

const NOW = '2101-03-15T14:10:00+08:00';
const TODAY = '2101-03-15';

test('打开首页即显示今天、会议室名称与人数、空着与被订的格（AC1、AC21）', async ({ browser }, testInfo) => {
  const a = await createRoom(testInfo, { capacity: 10, now: NOW });
  const b = await createRoom(testInfo, { capacity: 4, now: NOW });
  const other = await apiClient(testInfo, NOW);
  try {
    expect((await apiBook(other, { roomId: a.room.id, date: TODAY, start: '16:00', end: '17:00', topic: '季度复盘', booker: '王芳' })).status).toBe(201);
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto('/');
    const data = await schedule(page.request, TODAY);
    expect(data.now).toEqual(expectedNow(NOW));

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${dateLabel(TODAY)} 今天`);
    const table = page.getByRole('table', { name: `${dateLabel(TODAY)} 今天 各会议室日程` });
    await expect(table.getByRole('columnheader', { name: `${a.room.name} 能坐 10 人` })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: `${b.room.name} 能坐 4 人` })).toBeVisible();
    await expect(table.getByRole('button', { name: '季度复盘，王芳，16:00–17:00', exact: true })).toBeVisible();
    await expect(table.getByRole('button', { name: `预订 ${a.room.name} 14:00` })).toBeVisible();
    await expect(table.getByRole('button', { name: `预订 ${a.room.name} 13:30` })).toHaveCount(0);
    await expect(table.getByRole('button', { name: `预订 ${a.room.name} 17:00` })).toBeVisible();
    await expect(table.locator('tr.now-row')).toContainText('现在');

    // 会议室按新增先后；修改后位置不变
    const headers = async () => table.getByRole('columnheader').allInnerTexts();
    const idx = (list, name) => list.findIndex((t) => t.startsWith(name));
    let list = await headers();
    expect(idx(list, a.room.name)).toBeLessThan(idx(list, b.room.name));
    const renamed = uniqueName();
    expect((await a.admin.put(`/api/admin/rooms/${a.room.id}`, { data: { name: renamed, capacity: 12 } })).status()).toBe(200);
    await page.reload();
    list = await headers();
    expect(idx(list, renamed)).toBeGreaterThanOrEqual(0);
    expect(idx(list, renamed)).toBeLessThan(idx(list, b.room.name));
    await expect(table.getByRole('columnheader', { name: `${renamed} 能坐 12 人` })).toBeVisible();

    // 首页只有页脚的“会议室管理”入口，没有维护操作
    await expect(page.getByRole('contentinfo').getByRole('link', { name: '会议室管理' })).toBeVisible();
    await expect(page.getByRole('button', { name: /新增|修改|删除/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /新增|修改|删除/ })).toHaveCount(0);
    await context.close();
  } finally {
    await other.dispose();
    await a.cleanup();
    await b.cleanup();
  }
});

test('切换到前一天、后一天、任意日期，显示该日预订；过去日期只能查看（AC2、FR-003）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  const earlier = await apiClient(testInfo, '2101-03-13T09:00:00+08:00');
  try {
    expect((await apiBook(earlier, { roomId: r.room.id, date: '2101-03-14', start: '09:00', end: '10:30', topic: '昨天的会', booker: '赵磊' })).status).toBe(201);
    expect((await apiBook(earlier, { roomId: r.room.id, date: '2101-03-16', start: '10:00', end: '11:00', topic: '明天的会', booker: '刘洋' })).status).toBe(201);
    expect((await apiBook(earlier, { roomId: r.room.id, date: '2101-07-01', start: '08:00', end: '09:00', topic: '远期的会', booker: '周敏' })).status).toBe(201);
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto('/');
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText(`${dateLabel(TODAY)} 今天`);

    await page.getByRole('link', { name: '后一天' }).click();
    await expect(h1).toHaveText(dateLabel('2101-03-16'));
    await expect(page.getByRole('button', { name: '明天的会，刘洋，10:00–11:00', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '昨天的会，赵磊，09:00–10:30' })).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: '这是过去的日期' })).toHaveCount(0);

    await page.getByRole('link', { name: '前一天' }).click();
    await page.getByRole('link', { name: '前一天' }).click();
    await expect(h1).toHaveText(dateLabel('2101-03-14'));
    await expect(page.getByRole('status').filter({ hasText: '这是过去的日期，只能查看，不能预订。' })).toBeVisible();
    await expect(page.getByRole('button', { name: '昨天的会，赵磊，09:00–10:30', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: `预订 ${r.room.name} 15:00` })).toHaveCount(0);

    await page.getByLabel('选择日期').fill('2101-07-01');
    await expect(h1).toHaveText(dateLabel('2101-07-01'));
    await expect(page.getByRole('button', { name: '远期的会，周敏，08:00–09:00', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: `预订 ${r.room.name} 09:00` })).toBeVisible();

    await page.getByRole('link', { name: '今天', exact: true }).click();
    await expect(h1).toHaveText(`${dateLabel(TODAY)} 今天`);
    await context.close();
  } finally {
    await earlier.dispose();
    await r.cleanup();
  }
});
