// 首页“我今天的预订”（手机 375×667、触摸）：AC5、AC9、AC10、AC12。
import { test, expect } from '@playwright/test';
import { newDevice, createRoom, apiBook, dateLabel, uniqueName } from './helpers.js';
import { checkLayout } from './layout.js';

const at = (day, hhmm) => `${day}T${hhmm}:00+08:00`;
const region = (page) => page.getByRole('region', { name: '我今天的预订' });
const items = (page) => region(page).getByRole('button', { name: /在日程表中查看$/ });

async function book(req, body) {
  const r = await apiBook(req, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.booking;
}

async function createRooms(testInfo, n, now) {
  const made = [];
  try {
    for (let i = 0; i < n; i++) made.push(await createRoom(testInfo, { name: uniqueName('mt-'), capacity: 6, now }));
  } catch (e) {
    for (const r of made) await r.cleanup();
    throw e;
  }
  return { rooms: made.map((r) => r.room), async cleanup() { for (const r of made) await r.cleanup(); } };
}

test('手机：点一条切到该会议室页签并滚到该时段，闪框，不打开详情（AC5、AC9）', async ({ browser }, testInfo) => {
  const DAY = '2107-05-10';
  const { rooms: [r1, , r3], cleanup } = await createRooms(testInfo, 3, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await book(me.page.request, { roomId: r3.id, date: DAY, start: '19:00', end: '20:00', topic: '晚间对齐', booker: '林凡' });
    await book(me.page.request, { roomId: r1.id, date: DAY, start: '09:00', end: '10:00', topic: '早会', booker: '林凡' });
    await me.page.goto(`/?room=${r1.id}`);
    await expect(items(me.page)).toHaveCount(2);
    await expect(me.page.getByRole('tab', { name: `${r1.name} 6人` })).toHaveAttribute('aria-selected', 'true');
    await checkLayout(me.page, '首页：我今天的预订');

    await items(me.page).filter({ hasText: '19:00–20:00' }).tap();
    const tab3 = me.page.getByRole('tab', { name: `${r3.name} 6人` });
    await expect(tab3).toHaveAttribute('aria-selected', 'true');
    await expect(tab3).toBeInViewport();
    await expect(me.page).toHaveURL(new RegExp(`[?&]room=${r3.id}(&|$)`));
    const slot = me.page.locator('.mobile-view').getByRole('button', { name: '晚间对齐，林凡，19:00–20:00，我订的', exact: true });
    await expect(slot).toBeInViewport({ ratio: 0.9 });
    await expect(slot).toHaveClass(/jump-hl/);
    await expect(me.page.getByRole('dialog')).toHaveCount(0);
    await me.context.close();
  } finally { await cleanup(); }
});

test('手机：很多条、很长的主题时折叠、完整显示、布局不重叠（AC5、AC10）', async ({ browser }, testInfo) => {
  const DAY = '2107-05-12';
  const { rooms: [a], cleanup } = await createRooms(testInfo, 1, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    const LONG = ('讨论下季度市场推广预算分配与渠道合作方案以及线上活动排期和线下展会筹备的具体分工安排确认' + '最终版本号等事项').slice(0, 50);
    expect([...LONG].length).toBe(50);
    for (const [s, e, t] of [['09:00', '09:30', '甲'], ['10:00', '10:30', LONG], ['11:00', '11:30', '丙'], ['12:00', '12:30', '丁'], ['13:00', '13:30', '戊']]) {
      await book(me.page.request, { roomId: a.id, date: DAY, start: s, end: e, topic: t, booker: '何静' });
    }
    await me.page.goto(`/?room=${a.id}`);
    await expect(items(me.page)).toHaveCount(4);
    const more = region(me.page).getByRole('button', { name: '展开其余 1 条' });
    await expect(more).toBeVisible();
    await checkLayout(me.page, '首页：我今天的预订（折叠）');
    const topic = items(me.page).nth(1).locator('.mt-topic');
    await expect(topic).toHaveText(LONG);
    const fits = await topic.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
    expect(fits, '50 字主题完整显示，不被截断').toBe(true);
    await more.tap();
    await expect(items(me.page)).toHaveCount(5);
    await checkLayout(me.page, '首页：我今天的预订（展开）');
    await me.context.close();
  } finally { await cleanup(); }
});

test('手机：看明天时点一条，切回今天并定位（AC5、AC12）', async ({ browser }, testInfo) => {
  const DAY = '2107-05-14';
  const TOMORROW = '2107-05-15';
  const { rooms: [r1, r2], cleanup } = await createRooms(testInfo, 2, at(DAY, '08:00'));
  try {
    const me = await newDevice(browser, testInfo, at(DAY, '08:00'));
    await book(me.page.request, { roomId: r2.id, date: DAY, start: '17:30', end: '18:30', topic: '周报', booker: '高远' });
    await me.page.goto(`/?date=${TOMORROW}&room=${r1.id}`);
    await expect(me.page.getByRole('heading', { level: 1 })).toHaveText(dateLabel(TOMORROW));
    await expect(region(me.page)).toContainText(`你正在看 ${dateLabel(TOMORROW)}`);
    await checkLayout(me.page, '明天的首页：我今天的预订');
    await items(me.page).first().tap();
    await expect(me.page.getByRole('heading', { level: 1 })).toHaveText(`${dateLabel(DAY)} 今天`);
    await expect(me.page.getByRole('tab', { name: `${r2.name} 6人` })).toHaveAttribute('aria-selected', 'true');
    await expect(me.page).toHaveURL(new RegExp(`date=${DAY}&room=${r2.id}$`));
    const slot = me.page.locator('.mobile-view').getByRole('button', { name: '周报，高远，17:30–18:30，我订的', exact: true });
    await expect(slot).toBeInViewport({ ratio: 0.9 });
    await expect(me.page.getByRole('dialog')).toHaveCount(0);
    await me.context.close();
  } finally { await cleanup(); }
});
