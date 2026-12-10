// 首页“我今天的预订”（桌面 1280×800）：AC1～AC4、AC6、AC8～AC12。
// 每个用例自建会议室、在 finally 中清理；每个浏览器上下文是一台独立设备，这块按设备隔离。
import { test, expect } from '@playwright/test';
import { newDevice, apiClient, createRoom, apiBook, clockHeaders, dateLabel, uniqueName } from './helpers.js';

const at = (day, hhmm) => `${day}T${hhmm}:00+08:00`;
const region = (page) => page.getByRole('region', { name: '我今天的预订' });
const items = (page) => region(page).getByRole('button', { name: /在日程表中查看$/ });

async function book(req, body) {
  const r = await apiBook(req, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.booking;
}

/** 依次建 n 间会议室，返回 { rooms, cleanup }。 */
async function createRooms(testInfo, n, now) {
  const made = [];
  try {
    for (let i = 0; i < n; i++) made.push(await createRoom(testInfo, { name: uniqueName('mt-'), now }));
  } catch (e) {
    for (const r of made) await r.cleanup();
    throw e;
  }
  return { rooms: made.map((r) => r.room), async cleanup() { for (const r of made) await r.cleanup(); } };
}

test('列出本设备今天还没结束的预订，按开始时间；进行中有标记；不列出已结束、已取消、明天的和别的设备的（AC1、AC2、AC8）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-12';
  const TOMORROW = '2107-04-13';
  const { rooms: [a, b], cleanup } = await createRooms(testInfo, 2, at(DAY, '09:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '09:00'));
    const req = me.page.request;
    await book(req, { roomId: b.id, date: DAY, start: '14:00', end: '15:00', topic: '季度规划', booker: '李娜' });
    await book(req, { roomId: a.id, date: DAY, start: '09:00', end: '09:30', topic: '晨会', booker: '李娜' });
    await book(req, { roomId: a.id, date: DAY, start: '11:00', end: '12:00', topic: '客户沟通', booker: '李娜' });
    await book(req, { roomId: b.id, date: DAY, start: '09:30', end: '10:00', topic: '站会', booker: '李娜' });
    await book(req, { roomId: a.id, date: TOMORROW, start: '10:00', end: '11:00', topic: '明天的会', booker: '李娜' });
    const c = await book(req, { roomId: b.id, date: DAY, start: '16:00', end: '17:00', topic: '取消的会', booker: '李娜' });
    expect((await req.post(`/api/bookings/${c.id}/cancel`, { data: {} })).status()).toBe(200);
    const other = await apiClient(testInfo, at(DAY, '09:00'));
    await book(other, { roomId: a.id, date: DAY, start: '17:00', end: '18:00', topic: '别人的会', booker: '李娜' });
    await other.dispose();

    await me.context.setExtraHTTPHeaders(clockHeaders(at(DAY, '09:30')));
    await me.page.goto('/');
    await expect(region(me.page)).toBeVisible();
    await expect(region(me.page).getByRole('heading', { name: '我今天的预订' })).toBeVisible();
    await expect(region(me.page)).toContainText(`${dateLabel(DAY)} · 3 条还没结束`);
    await expect(region(me.page)).not.toContainText('你正在看');
    const rb = await region(me.page).boundingBox();
    const db = await me.page.locator('.datebar').boundingBox();
    expect(rb.y + rb.height).toBeLessThanOrEqual(db.y);
    await expect(items(me.page)).toHaveText([
      new RegExp(`^09:30–10:00${b.name}进行中站会`),
      new RegExp(`^11:00–12:00${a.name}客户沟通`),
      new RegExp(`^14:00–15:00${b.name}季度规划`),
    ]);
    await expect(items(me.page).nth(0)).toHaveAccessibleName(`${b.name} 09:30–10:00 站会 进行中，在日程表中查看`);
    await expect(items(me.page).nth(1).locator('.live-tag')).toHaveCount(0);
    for (const t of ['晨会', '明天的会', '取消的会', '别人的会']) await expect(region(me.page)).not.toContainText(t);
    await me.context.close();
  } finally { await cleanup(); }
});

test('没有可列出的预订时不显示这块（AC3）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-14';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const fresh = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await fresh.page.goto('/');
    await expect(fresh.page.locator('#dateTitle')).toContainText(dateLabel(DAY));
    await expect(region(fresh.page)).toHaveCount(0);
    await expect(fresh.page.getByText('我今天的预订')).toHaveCount(0);
    await expect(fresh.page.locator('#myToday')).toBeEmpty();
    await fresh.context.close();

    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    const req = me.page.request;
    await book(req, { roomId: a.id, date: DAY, start: '08:00', end: '08:30', topic: '会结束', booker: '张伟' });
    await book(req, { roomId: a.id, date: '2107-04-15', start: '10:00', end: '11:00', topic: '明天', booker: '张伟' });
    const c = await book(req, { roomId: a.id, date: DAY, start: '15:00', end: '16:00', topic: '取消', booker: '张伟' });
    expect((await req.post(`/api/bookings/${c.id}/cancel`, { data: {} })).status()).toBe(200);
    await me.context.setExtraHTTPHeaders(clockHeaders(at(DAY, '08:30')));
    await me.page.goto('/');
    await expect(me.page.locator('#dateTitle')).toContainText(dateLabel(DAY));
    await expect(me.page.locator('.desktop-view')).toBeVisible();
    await expect(region(me.page)).toHaveCount(0);
    await expect(me.page.getByText('我今天的预订')).toHaveCount(0);
    await me.context.close();
  } finally { await cleanup(); }
});

test('点一条：表格纵向、横向滚动到该预订的格并闪框，不打开详情（AC4、AC9）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-16';
  const { rooms, cleanup } = await createRooms(testInfo, 9, at(DAY, '08:00'));
  const last = rooms[rooms.length - 1];
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await book(me.page.request, { roomId: last.id, date: DAY, start: '19:00', end: '20:00', topic: '晚间复盘', booker: '周敏' });
    await me.page.goto('/');
    const target = me.page.locator('.desktop-view').getByRole('button', { name: '晚间复盘，周敏，19:00–20:00，我订的', exact: true });
    await expect(target).toBeVisible();
    await expect(target).not.toBeInViewport();
    const scroller = me.page.locator('.grid-scroll');
    const sw = await scroller.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, left: el.scrollLeft, right: el.getBoundingClientRect().right }));
    expect(sw.sw).toBeGreaterThan(sw.cw);
    expect(sw.left).toBe(0);
    // 目标会议室是最右一列时（没有其他用例在它之后建会议室），它在横向上也必须滚动才能看到
    const isRightmost = await me.page.evaluate((id) => {
      const ths = [...document.querySelectorAll('.desktop-view thead th')];
      return ths[ths.length - 1].textContent.startsWith(id);
    }, last.name);
    if (isRightmost) expect((await target.boundingBox()).x).toBeGreaterThan(sw.right);

    await items(me.page).first().click();
    await expect(target).toBeInViewport({ ratio: 0.9 });
    await expect(target).toHaveClass(/jump-hl/);
    await expect(target).toBeFocused();
    if (isRightmost) expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(me.page.getByRole('dialog')).toHaveCount(0);
    await expect(target).not.toHaveClass(/jump-hl/, { timeout: 5000 });
    await expect(me.page.getByRole('dialog')).toHaveCount(0);
    await me.context.close();
  } finally { await cleanup(); }
});

test('看别的日期时也显示今天的预订；点一条切回今天并定位，后退回到原日期（AC12）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-19';
  const TOMORROW = '2107-04-20';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await book(me.page.request, { roomId: a.id, date: DAY, start: '18:30', end: '19:30', topic: '今天的评审', booker: '陈晨' });
    await book(me.page.request, { roomId: a.id, date: TOMORROW, start: '09:00', end: '10:00', topic: '明天的评审', booker: '陈晨' });
    await me.page.goto(`/?date=${TOMORROW}`);
    await expect(me.page.locator('#dateTitle')).toHaveText(dateLabel(TOMORROW));
    await expect(region(me.page)).toContainText(`${dateLabel(DAY)} · 1 条还没结束 · 你正在看 ${dateLabel(TOMORROW)}，点一条回到今天的日程`);
    await expect(items(me.page)).toHaveText([new RegExp(`^18:30–19:30${a.name}今天的评审`)]);

    await items(me.page).first().click();
    await expect(me.page.locator('#dateTitle')).toHaveText(`${dateLabel(DAY)} 今天`);
    await expect(me.page).toHaveURL(new RegExp(`[?&]date=${DAY}(&|$)`));
    const target = me.page.locator('.desktop-view').getByRole('button', { name: '今天的评审，陈晨，18:30–19:30，我订的', exact: true });
    await expect(target).toBeInViewport({ ratio: 0.9 });
    await expect(target).toHaveClass(/jump-hl/);
    await expect(region(me.page)).not.toContainText('你正在看');
    await expect(me.page.getByRole('dialog')).toHaveCount(0);

    await me.page.goBack();
    await expect(me.page).toHaveURL(new RegExp(`[?&]date=${TOMORROW}(&|$)`));
    await expect(me.page.locator('#dateTitle')).toHaveText(dateLabel(TOMORROW));
    await expect(region(me.page)).toContainText(`你正在看 ${dateLabel(TOMORROW)}`);
    await me.context.close();
  } finally { await cleanup(); }
});

test('超过 4 条时先显示 4 条，可展开、收起（AC10）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-21';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    for (const [s, e] of [['09:00', '09:30'], ['10:00', '10:30'], ['11:00', '11:30'], ['12:00', '12:30'], ['13:00', '13:30']]) {
      await book(me.page.request, { roomId: a.id, date: DAY, start: s, end: e, topic: '会' + s, booker: '赵磊' });
    }
    await me.page.goto('/');
    await expect(region(me.page)).toContainText('5 条还没结束');
    await expect(items(me.page)).toHaveCount(4);
    const more = region(me.page).getByRole('button', { name: '展开其余 1 条' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(items(me.page)).toHaveCount(5);
    await expect(items(me.page).nth(4)).toContainText('13:00–13:30');
    const less = region(me.page).getByRole('button', { name: '收起' });
    await expect(less).toHaveAttribute('aria-expanded', 'true');
    await expect(less).toBeFocused();
    await less.click();
    await expect(items(me.page)).toHaveCount(4);
    await expect(region(me.page).getByRole('button', { name: '展开其余 1 条' })).toBeVisible();
    await me.context.close();
  } finally { await cleanup(); }
});

test('在首页取消后这块同步更新，取消唯一一条后不再显示（AC6）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-23';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await book(me.page.request, { roomId: a.id, date: DAY, start: '10:00', end: '11:00', topic: '甲议题', booker: '孙丽' });
    await book(me.page.request, { roomId: a.id, date: DAY, start: '15:00', end: '16:00', topic: '乙议题', booker: '孙丽' });
    await me.page.goto('/');
    await expect(items(me.page)).toHaveCount(2);
    for (const [name, left] of [['甲议题，孙丽，10:00–11:00，我订的', 1], ['乙议题，孙丽，15:00–16:00，我订的', 0]]) {
      await me.page.locator('.desktop-view').getByRole('button', { name, exact: true }).click();
      await me.page.getByRole('dialog').getByRole('button', { name: '取消这条预订' }).click();
      await me.page.getByRole('button', { name: '确定取消' }).click();
      await expect(me.page.getByRole('status').filter({ hasText: '已取消，该时段恢复为空着' })).toBeVisible();
      if (left) {
        await expect(items(me.page)).toHaveCount(1);
        await expect(items(me.page).first()).toContainText('乙议题');
        await expect(region(me.page)).toContainText('1 条还没结束');
      } else {
        await expect(region(me.page)).toHaveCount(0);
        await expect(me.page.getByText('我今天的预订')).toHaveCount(0);
      }
    }
    await me.context.close();
  } finally { await cleanup(); }
});

test('日程加载失败时不显示这块，重试成功后显示（AC11）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-26';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await book(me.page.request, { roomId: a.id, date: DAY, start: '10:00', end: '11:00', topic: '重试后可见', booker: '吴昊' });
    await me.page.route('**/api/schedule**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"x"}}' }));
    await me.page.goto('/');
    await expect(me.page.getByText('日程没有加载出来')).toBeVisible();
    await expect(region(me.page)).toHaveCount(0);
    await expect(me.page.getByText('我今天的预订')).toHaveCount(0);
    await me.page.unroute('**/api/schedule**');
    await me.page.getByRole('button', { name: '重试' }).click();
    await expect(items(me.page)).toHaveText([/重试后可见/]);
    await me.context.close();
  } finally { await cleanup(); }
});

test('主题按文字显示，不执行（安全）', async ({ browser }, testInfo) => {
  const DAY = '2107-04-28';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    let dialogs = 0;
    me.page.on('dialog', async (d) => { dialogs++; await d.dismiss(); });
    const topic = '<img src=x onerror=alert(1)>';
    await book(me.page.request, { roomId: a.id, date: DAY, start: '10:00', end: '11:00', topic, booker: '郑凯' });
    await me.page.goto('/');
    await expect(items(me.page).first().locator('.mt-topic')).toHaveText(topic);
    await expect(me.page.locator('#myToday img')).toHaveCount(0);
    await expect(me.page.locator('img[src="x"]')).toHaveCount(0);
    expect(dialogs).toBe(0);
    await me.context.close();
  } finally { await cleanup(); }
});
