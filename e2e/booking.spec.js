// AC3、AC4、AC5、AC13、AC14、AC15、AC16、AC17：预订、校验与撞车。
import { test, expect } from '@playwright/test';
import { newDevice, apiClient, createRoom, apiBook, schedule, expectedNow, dateLabel } from './helpers.js';

const NOW = '2102-05-10T14:10:00+08:00';
const TODAY = '2102-05-10';
const TOMORROW = '2102-05-11';

const mineIn = (data, roomId) => data.bookings.filter((b) => b.roomId === roomId);

test('点空格进入预订，填好提交成功，刷新后显示（AC3、FR-014）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto(`/?date=${TOMORROW}`);
    await page.getByRole('button', { name: `预订 ${r.room.name} 15:00` }).click();
    await expect(page).toHaveURL(/\/book\.html\?/);
    await expect(page.getByLabel('会议室')).toHaveValue(String(r.room.id));
    await expect(page.getByLabel('日期')).toHaveValue(TOMORROW);
    await expect(page.getByLabel('开始时间')).toHaveValue('15:00');
    await expect(page.getByLabel('结束时间')).toHaveValue('15:30');
    await page.getByLabel('结束时间').selectOption('16:30');
    await expect(page.getByText('共 1.5 小时（3 格）')).toBeVisible();
    await page.getByLabel('会议主题').fill('产品周会');
    await expect(page.getByText('4/50')).toBeVisible();
    await page.getByLabel('预订人').fill('张三');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();
    await expect(page.getByText('「产品周会」 · 张三')).toBeVisible();
    await expect(page.getByText(`${dateLabel(TOMORROW)} 15:00–16:30`)).toBeVisible();
    await expect(page.getByText('只能在本设备、本浏览器上取消').first()).toBeVisible();
    await page.getByRole('link', { name: '回到日程' }).click();
    const block = page.getByRole('button', { name: '产品周会，张三，15:00–16:30，我订的', exact: true });
    await expect(block).toBeVisible();
    await page.reload();
    await expect(block).toBeVisible();
    await expect(page.getByRole('button', { name: `预订 ${r.room.name} 15:30` })).toHaveCount(0);
    await context.close();
  } finally { await r.cleanup(); }
});

test('缺主题或预订人（含只填空格）不能提交，提示缺少哪一项（AC3）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto(`/book.html?room=${r.room.id}&date=${TOMORROW}&start=10:00`);
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('alert').first()).toHaveText(/^还缺少：会议主题、预订人/);
    await page.getByLabel('会议主题').fill('   ');
    await page.getByLabel('预订人').fill('李四');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('alert').first()).toHaveText(/^还缺少：会议主题。/);
    await expect(page.getByText('请填写会议主题')).toBeVisible();
    await page.getByLabel('会议主题').fill('周会');
    await page.getByLabel('预订人').fill('  ');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('alert').first()).toHaveText(/^还缺少：预订人。/);
    // 绕过页面直接提交同样被拒绝
    const api = await apiBook(page.request, { roomId: r.room.id, date: TOMORROW, start: '10:00', end: '11:00', topic: ' ', booker: '' });
    expect(api.status).toBe(400);
    expect(api.body.error.fields).toEqual({ topic: 'REQUIRED', booker: 'REQUIRED' });
    expect(mineIn(await schedule(page.request, TOMORROW), r.room.id)).toHaveLength(0);
    await context.close();
  } finally { await r.cleanup(); }
});

test('已过去的格不能订，今天正在进行的那一格可以；结束不晚于开始与非格边界一律不成功（AC4、AC13、AC14）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto('/');
    expect((await schedule(page.request, TODAY)).now).toEqual(expectedNow(NOW));
    await expect(page.getByRole('button', { name: `预订 ${r.room.name} 13:30` })).toHaveCount(0);
    await expect(page.getByRole('button', { name: `预订 ${r.room.name} 14:00` })).toBeVisible();

    // 页面：选已过去的 13:30 开始，提示已经过去
    await page.goto(`/book.html?room=${r.room.id}&date=${TODAY}&start=13:30`);
    await page.getByLabel('会议主题').fill('补会');
    await page.getByLabel('预订人').fill('王五');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('alert').first()).toContainText('这个时段已经过去，不能预订');

    // 页面：结束时间只列出晚于开始的格
    await page.getByLabel('开始时间').selectOption('16:00');
    const ends = await page.getByLabel('结束时间').locator('option').allTextContents();
    expect(ends[0]).toBe('16:30');
    expect(ends.at(-1)).toBe('20:00');

    // 接口：结束不晚于开始、非格边界、过去
    const req = page.request;
    const cases = [
      [{ start: '15:00', end: '15:00' }, 'END_NOT_AFTER_START'],
      [{ start: '15:00', end: '14:30' }, 'END_NOT_AFTER_START'],
      [{ start: '09:15', end: '10:00', date: TOMORROW }, 'INVALID_TIME'],
      [{ start: '19:30', end: '20:30', date: TOMORROW }, 'INVALID_TIME'],
      [{ start: '07:30', end: '08:30', date: TOMORROW }, 'INVALID_TIME'],
    ];
    for (const [over, code] of cases) {
      const res = await apiBook(req, { roomId: r.room.id, date: TODAY, ...over });
      expect(res.status, JSON.stringify(over)).toBe(400);
      expect(Object.values(res.body.error.fields)).toContain(code);
    }
    const past = await apiBook(req, { roomId: r.room.id, date: TODAY, start: '13:30', end: '14:00' });
    expect(past.body.error.code).toBe('SLOT_PAST');
    expect(mineIn(await schedule(req, TODAY), r.room.id)).toHaveLength(0);
    expect(mineIn(await schedule(req, TOMORROW), r.room.id)).toHaveLength(0);

    // 14:10 订 14:00–14:30 成功
    await page.goto(`/book.html?room=${r.room.id}&date=${TODAY}&start=14:00`);
    await page.getByLabel('会议主题').fill('临时会');
    await page.getByLabel('预订人').fill('王五');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();

    // 全天 08:00–20:00 一次订下
    await page.goto(`/book.html?room=${r.room.id}&date=${TOMORROW}&start=08:00`);
    await page.getByLabel('结束时间').selectOption('20:00');
    await expect(page.getByText('共 12 小时（24 格）')).toBeVisible();
    await page.getByLabel('会议主题').fill('全天培训');
    await page.getByLabel('预订人').fill('周敏');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();
    const day = mineIn(await schedule(req, TOMORROW), r.room.id);
    expect(day.map((b) => [b.start, b.end])).toEqual([['08:00', '20:00']]);
    await context.close();
  } finally { await r.cleanup(); }
});

test('撞车时列出全部重叠预订；首尾相接与不同会议室都可以（AC5、AC15）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  const r2 = await createRoom(testInfo, { now: NOW });
  const other = await apiClient(testInfo, NOW);
  try {
    expect((await apiBook(other, { roomId: r.room.id, date: TOMORROW, start: '15:00', end: '15:30', topic: '客户电话', booker: '甲' })).status).toBe(201);
    expect((await apiBook(other, { roomId: r.room.id, date: TOMORROW, start: '16:00', end: '16:30', topic: '需求评审', booker: '乙' })).status).toBe(201);
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto(`/book.html?room=${r.room.id}&date=${TOMORROW}&start=14:30`);
    await page.getByLabel('结束时间').selectOption('16:30');
    await page.getByLabel('会议主题').fill('方案讨论');
    await page.getByLabel('预订人').fill('陈静');
    await page.getByRole('button', { name: '确认预订' }).click();
    const alert = page.getByRole('alert').first();
    await expect(alert).toHaveText(/^和已有的预订撞了/);
    await expect(alert).toContainText(`甲 订的「客户电话」，${r.room.name} ${dateLabel(TOMORROW)} 15:00–15:30`);
    await expect(alert).toContainText(`乙 订的「需求评审」，${r.room.name} ${dateLabel(TOMORROW)} 16:00–16:30`);
    await expect(alert.getByRole('link', { name: '看这间会议室的空闲时段' })).toHaveAttribute('href', `/?date=${TOMORROW}&room=${r.room.id}`);
    // 已填内容保留
    await expect(page.getByLabel('会议主题')).toHaveValue('方案讨论');
    expect(mineIn(await schedule(page.request, TOMORROW), r.room.id)).toHaveLength(2);

    // 首尾相接不算撞车
    await page.getByLabel('开始时间').selectOption('15:30');
    await page.getByLabel('结束时间').selectOption('16:00');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();
    // 不同会议室同一时段可以
    expect((await apiBook(page.request, { roomId: r2.room.id, date: TOMORROW, start: '15:00', end: '16:30' })).status).toBe(201);
    await context.close();
  } finally {
    await other.dispose();
    await r.cleanup();
    await r2.cleanup();
  }
});

test('本设备记住上次预订成功的名字，另一台设备为空（AC16）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto(`/book.html?room=${r.room.id}&date=${TOMORROW}&start=09:00`);
    await expect(page.getByLabel('预订人')).toHaveValue('');
    await page.getByLabel('会议主题').fill('周会');
    await page.getByLabel('预订人').fill('张三');
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();
    await page.getByRole('link', { name: '再订一间' }).click();
    await expect(page.getByLabel('预订人')).toHaveValue('张三');
    await expect(page.getByText('已填入本设备上次用的名字，可以改。')).toBeVisible();
    await page.getByLabel('预订人').fill('张三丰');
    await expect(page.getByLabel('预订人')).toHaveValue('张三丰');

    const other = await newDevice(browser, testInfo, NOW);
    await other.page.goto(`/book.html?room=${r.room.id}&date=${TOMORROW}&start=10:00`);
    await expect(other.page.getByLabel('预订人')).toHaveValue('');
    await other.context.close();
    await context.close();
  } finally { await r.cleanup(); }
});

test('主题 51 字、预订人 21 字不能提交；50 字、20 字可以（AC17）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto(`/book.html?room=${r.room.id}&date=${TOMORROW}&start=09:00`);
    await page.getByLabel('会议主题').fill('题'.repeat(51));
    await page.getByLabel('预订人').fill('名'.repeat(21));
    await expect(page.getByText('51/50')).toBeVisible();
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByText('会议主题最多 50 个字')).toBeVisible();
    await expect(page.getByText('预订人名字最多 20 个字')).toBeVisible();
    const api = await apiBook(page.request, { roomId: r.room.id, date: TOMORROW, start: '09:00', end: '09:30', topic: '题'.repeat(51), booker: '名'.repeat(21) });
    expect(api.body.error.fields).toEqual({ topic: 'TOO_LONG', booker: 'TOO_LONG' });
    expect(mineIn(await schedule(page.request, TOMORROW), r.room.id)).toHaveLength(0);

    await page.getByLabel('会议主题').fill('题'.repeat(50));
    await page.getByLabel('预订人').fill('名'.repeat(20));
    await page.getByRole('button', { name: '确认预订' }).click();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();
    await context.close();
  } finally { await r.cleanup(); }
});
