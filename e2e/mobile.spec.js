// AC12：375×667 手机屏幕上只用触摸完成查看、预订（含撞车）、取消、口令与会议室维护。
import { test, expect } from '@playwright/test';
import { newDevice, apiClient, createRoom, apiBook, dateLabel, uniqueName, ADMIN_PW } from './helpers.js';
import { checkLayout } from './layout.js';

const NOW = '2106-04-14T14:10:00+08:00';
const TODAY = '2106-04-14';
const TOMORROW = '2106-04-15';

test('手机：查看、切换日期、点开预订、预订（缺项与撞车）、取消（AC12）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { capacity: 6, now: NOW });
  const other = await apiClient(testInfo, NOW);
  try {
    expect((await apiBook(other, { roomId: r.room.id, date: TODAY, start: '15:00', end: '16:00', topic: '和星辰科技沟通明年合同续签与报价调整的细节问题', booker: '欧阳晓晓' })).status).toBe(201);
    expect((await apiBook(other, { roomId: r.room.id, date: TOMORROW, start: '10:00', end: '11:00', topic: '需求评审', booker: '王芳' })).status).toBe(201);
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto(`/?room=${r.room.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${dateLabel(TODAY)} 今天`);
    await expect(page.getByRole('table')).toBeHidden();
    const tab = page.getByRole('tab', { name: `${r.room.name} 6人` });
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await checkLayout(page, '首页');

    // 查看：点开别人的预订
    await page.getByRole('button', { name: /^和星辰科技.*，欧阳晓晓，15:00–16:00$/ }).tap();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toContainText('不是在本设备上订的');
    await checkLayout(page, '详情弹窗');
    await dlg.getByRole('button', { name: '关闭' }).tap();

    // 切换日期
    await page.getByRole('link', { name: '后一天' }).tap();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(dateLabel(TOMORROW));
    await page.getByRole('tab', { name: `${r.room.name} 6人` }).tap();
    await expect(page.getByRole('button', { name: '需求评审，王芳，10:00–11:00', exact: true })).toBeVisible();
    await checkLayout(page, '明天的首页');

    // 预订：撞车
    await page.getByRole('button', { name: `预订 ${r.room.name} 09:30` }).tap();
    await expect(page).toHaveURL(/\/book\.html\?/);
    await checkLayout(page, '预订页');
    await page.getByRole('button', { name: '确认预订' }).tap();
    await expect(page.getByRole('alert').first()).toHaveText(/^还缺少：会议主题、预订人/);
    await checkLayout(page, '预订页：缺项');
    await page.getByLabel('结束时间').selectOption('10:30');
    await page.getByLabel('会议主题').tap();
    await page.getByLabel('会议主题').fill('周会');
    await page.getByLabel('预订人').fill('张三');
    await page.getByRole('button', { name: '确认预订' }).tap();
    await expect(page.getByRole('alert').first()).toHaveText(/^和已有的预订撞了/);
    await expect(page.getByRole('alert').first()).toContainText('王芳 订的「需求评审」');
    await checkLayout(page, '预订页：撞车');
    // 改时间后成功
    await page.getByLabel('结束时间').selectOption('10:00');
    await page.getByRole('button', { name: '确认预订' }).tap();
    await expect(page.getByRole('heading', { name: '预订成功' })).toBeVisible();
    await checkLayout(page, '预订成功');

    // 取消
    await page.getByRole('link', { name: '回到日程' }).tap();
    await page.getByRole('button', { name: '周会，张三，09:30–10:00，我订的', exact: true }).tap();
    await checkLayout(page, '我订的详情');
    await page.getByRole('button', { name: '取消这条预订' }).tap();
    await expect(page.getByRole('dialog', { name: '确定取消这条预订？' })).toBeVisible();
    await checkLayout(page, '取消确认');
    await page.getByRole('button', { name: '确定取消' }).tap();
    await expect(page.getByRole('status').filter({ hasText: '已取消，该时段恢复为空着' })).toBeVisible();
    await expect(page.getByRole('button', { name: `预订 ${r.room.name} 09:30` })).toBeVisible();
    await context.close();
  } finally {
    await other.dispose();
    await r.cleanup();
  }
});

test('手机：输入口令，新增、修改、删除会议室（AC12）', async ({ browser }, testInfo) => {
  const name = uniqueName();
  const renamed = uniqueName();
  const { page, context } = await newDevice(browser, testInfo, NOW);
  try {
    await page.goto('/');
    await page.getByRole('link', { name: '会议室管理' }).tap();
    await expect(page).toHaveURL(/\/admin-login\.html$/);
    await checkLayout(page, '口令页');
    await page.getByLabel('管理员口令').tap();
    await page.getByLabel('管理员口令').fill('wrong');
    await page.getByRole('button', { name: '进入管理' }).tap();
    await expect(page.getByRole('alert')).toContainText('口令不对');
    await checkLayout(page, '口令页：口令不对');
    await page.getByLabel('管理员口令').fill(ADMIN_PW);
    await page.getByRole('button', { name: '进入管理' }).tap();
    await expect(page).toHaveURL(/\/admin\.html$/);
    await checkLayout(page, '管理页');

    await page.getByRole('button', { name: '新增会议室' }).tap();
    let dlg = page.getByRole('dialog', { name: '新增会议室' });
    await dlg.getByLabel('名称').fill(name);
    await dlg.getByLabel('能坐几个人').fill('0');
    await dlg.getByRole('button', { name: '保存' }).tap();
    await expect(dlg.getByText('能坐几个人要填 1–999 的整数')).toBeVisible();
    await checkLayout(page, '新增弹窗：出错');
    await dlg.getByLabel('能坐几个人').fill('8');
    await dlg.getByRole('button', { name: '保存' }).tap();
    await expect(page.getByRole('row').filter({ hasText: name })).toContainText('能坐 8 人');

    await page.getByRole('button', { name: `修改 ${name}` }).tap();
    dlg = page.getByRole('dialog', { name: '修改会议室' });
    await checkLayout(page, '修改弹窗');
    await dlg.getByLabel('名称').fill(renamed);
    await dlg.getByRole('button', { name: '保存' }).tap();
    await expect(page.getByRole('row').filter({ hasText: renamed })).toContainText('能坐 8 人');

    await page.getByRole('button', { name: `删除 ${renamed}` }).tap();
    await expect(page.getByRole('dialog', { name: `删除「${renamed}」？` })).toBeVisible();
    await checkLayout(page, '删除确认');
    await page.getByRole('button', { name: '确定删除' }).tap();
    await expect(page.getByRole('row').filter({ hasText: renamed })).toHaveCount(0);
    await page.getByRole('button', { name: '退出管理' }).tap();
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await context.close();
    const later = await apiClient(testInfo, '2999-12-31T21:00:00+08:00');
    await later.post('/api/admin/session', { data: { password: ADMIN_PW } });
    const rooms = (await (await later.get('/api/admin/rooms')).json()).rooms;
    for (const x of rooms.filter((y) => [name, renamed].includes(y.name))) await later.delete(`/api/admin/rooms/${x.id}`, { data: {} });
    await later.dispose();
  }
});
