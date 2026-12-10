// AC9、AC10、AC19、AC20、AC22、AC23：管理员口令与会议室维护。
import { test, expect } from '@playwright/test';
import { newDevice, apiClient, createRoom, apiBook, schedule, uniqueName, ADMIN_PW, clockHeaders } from './helpers.js';

const NOW = '2105-11-08T10:20:00+08:00';
const TODAY = '2105-11-08';

async function login(page) {
  await page.goto('/admin-login.html');
  await page.getByLabel('管理员口令').fill(ADMIN_PW);
  await page.getByRole('button', { name: '进入管理' }).click();
  await expect(page).toHaveURL(/\/admin\.html$/);
  await expect(page.getByRole('heading', { name: '会议室管理' })).toBeVisible();
}

/** 用远期“现在”删除用例里在页面上新增的会议室。 */
async function removeByName(testInfo, names) {
  const later = await apiClient(testInfo, '2999-12-31T21:00:00+08:00');
  await later.post('/api/admin/session', { data: { password: ADMIN_PW } });
  const rooms = (await (await later.get('/api/admin/rooms')).json()).rooms;
  for (const r of rooms.filter((x) => names.includes(x.name))) await later.delete(`/api/admin/rooms/${r.id}`, { data: {} });
  await later.dispose();
}

test('口令不对不能进入；输对后新增、修改、删除会议室，首页按新信息显示（AC9、AC19）', async ({ browser }, testInfo) => {
  const name = uniqueName();
  const renamed = uniqueName();
  const twenty = uniqueName('e2e-二十字').padEnd(20, '字').slice(0, 20);
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto('/');
    await page.getByRole('link', { name: '会议室管理' }).click();
    await expect(page).toHaveURL(/\/admin-login\.html$/);
    await page.getByLabel('管理员口令').fill('not-the-password');
    await page.getByRole('button', { name: '进入管理' }).click();
    await expect(page.getByRole('alert')).toContainText('口令不对，请重新输入');
    await expect(page).toHaveURL(/\/admin-login\.html$/);
    await login(page);
    await expect(page.getByText('管理员', { exact: true })).toBeVisible();

    // 新增：校验
    await page.getByRole('button', { name: '新增会议室' }).click();
    let dlg = page.getByRole('dialog', { name: '新增会议室' });
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(dlg.getByText('请填写名称')).toBeVisible();
    await expect(dlg.getByText('能坐几个人要填 1–999 的整数')).toBeVisible();
    await dlg.getByLabel('名称').fill('   ');
    await dlg.getByLabel('能坐几个人').fill('6');
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(dlg.getByText('请填写名称')).toBeVisible();
    await dlg.getByLabel('名称').fill('名'.repeat(21));
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(dlg.getByText('名称最多 20 个字')).toBeVisible();
    await expect(dlg.getByLabel('名称')).toHaveValue('名'.repeat(21));
    await dlg.getByLabel('名称').fill(name);
    for (const bad of ['0', '1000', '1.5', '-1', 'abc']) {
      await dlg.getByLabel('能坐几个人').fill(bad);
      await dlg.getByRole('button', { name: '保存' }).click();
      await expect(dlg.getByText('能坐几个人要填 1–999 的整数')).toBeVisible();
      await expect(dlg.getByLabel('能坐几个人')).toHaveValue(bad);
      await expect(dlg.getByLabel('名称')).toHaveValue(name);
    }
    await dlg.getByLabel('能坐几个人').fill('6');
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('status').filter({ hasText: `已新增「${name}」` })).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toContainText('能坐 6 人');
    await expect(row).toContainText('没有未来预订');

    // 首页立即按新信息显示
    const home = await newDevice(browser, testInfo, NOW);
    await home.page.goto('/');
    await expect(home.page.getByRole('columnheader', { name: `${name} 能坐 6 人` })).toBeVisible();

    // 重名不能保存
    await page.getByRole('button', { name: '新增会议室' }).click();
    dlg = page.getByRole('dialog', { name: '新增会议室' });
    await dlg.getByLabel('名称').fill(` ${name} `);
    await dlg.getByLabel('能坐几个人').fill('3');
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(dlg.getByText(`已经有叫「${name}」的会议室了，换个名称`)).toBeVisible();
    // 20 字与 1、999 可以
    await dlg.getByLabel('名称').fill(twenty);
    await dlg.getByLabel('能坐几个人').fill('1');
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('row').filter({ hasText: twenty })).toContainText('能坐 1 人');

    // 修改
    await page.getByRole('button', { name: `修改 ${name}` }).click();
    dlg = page.getByRole('dialog', { name: '修改会议室' });
    await expect(dlg.getByLabel('名称')).toHaveValue(name);
    await expect(dlg.getByLabel('能坐几个人')).toHaveValue('6');
    await dlg.getByLabel('能坐几个人').fill('999');
    await dlg.getByLabel('名称').fill(renamed);
    await dlg.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('status').filter({ hasText: '已保存，首页已按新信息显示' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: renamed })).toContainText('能坐 999 人');
    await home.page.reload();
    await expect(home.page.getByRole('columnheader', { name: `${renamed} 能坐 999 人` })).toBeVisible();
    await expect(home.page.getByRole('columnheader', { name: `${name} 能坐 6 人` })).toHaveCount(0);

    // 删除（没有未来预订）
    await page.getByRole('button', { name: `删除 ${renamed}` }).click();
    dlg = page.getByRole('dialog', { name: `删除「${renamed}」？` });
    await expect(dlg).toContainText('过去的预订记录仍会保留');
    await dlg.getByRole('button', { name: '不删除' }).click();
    await expect(page.getByRole('row').filter({ hasText: renamed })).toBeVisible();
    await page.getByRole('button', { name: `删除 ${renamed}` }).click();
    await page.getByRole('button', { name: '确定删除' }).click();
    await expect(page.getByRole('status').filter({ hasText: `已删除「${renamed}」` })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: renamed })).toHaveCount(0);
    await home.page.reload();
    await expect(home.page.getByRole('columnheader', { name: new RegExp(`^${renamed} `) })).toHaveCount(0);
    await home.context.close();
    await context.close();
  } finally {
    await removeByName(testInfo, [name, renamed, twenty]);
  }
});

test('有未来预订不能删除并显示条数；取消后可以删除，删除后不能再订、名称可再用（AC20）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const user = await newDevice(browser, testInfo, NOW);
    const b1 = (await apiBook(user.page.request, { roomId: r.room.id, date: TODAY, start: '11:00', end: '12:00' })).body.booking;
    const b2 = (await apiBook(user.page.request, { roomId: r.room.id, date: '2105-11-09', start: '09:00', end: '10:00' })).body.booking;
    // 进行中的不算未来预订
    expect((await apiBook(user.page.request, { roomId: r.room.id, date: TODAY, start: '10:00', end: '10:30' })).status).toBe(201);

    const { page, context } = await newDevice(browser, testInfo, NOW);
    await login(page);
    await expect(page.getByRole('row').filter({ hasText: r.room.name })).toContainText('2 条未来预订');
    await page.getByRole('button', { name: `删除 ${r.room.name}` }).click();
    const blocked = page.getByRole('dialog', { name: `不能删除「${r.room.name}」` });
    await expect(blocked).toContainText('还有 2 条未来预订，不能删除');
    await blocked.getByRole('button', { name: '知道了' }).click();
    await expect(blocked).toHaveCount(0);

    for (const b of [b1, b2]) expect((await user.page.request.post(`/api/bookings/${b.id}/cancel`, { data: {} })).status()).toBe(200);
    await page.reload();
    await expect(page.getByRole('row').filter({ hasText: r.room.name })).toContainText('没有未来预订');
    await page.getByRole('button', { name: `删除 ${r.room.name}` }).click();
    await page.getByRole('button', { name: '确定删除' }).click();
    await expect(page.getByRole('row').filter({ hasText: r.room.name })).toHaveCount(0);

    expect((await schedule(user.page.request, TODAY)).rooms.some((x) => x.id === r.room.id)).toBe(false);
    const nb = await apiBook(user.page.request, { roomId: r.room.id, date: '2105-11-10', start: '09:00', end: '10:00' });
    expect(nb.status).toBe(404);
    expect(nb.body.error.code).toBe('ROOM_NOT_FOUND');
    const again = await r.admin.post('/api/admin/rooms', { data: { name: r.room.name, capacity: 3 } });
    expect(again.status()).toBe(201);
    await r.admin.delete(`/api/admin/rooms/${(await again.json()).room.id}`, { data: {} });
    await user.context.close();
    await context.close();
  } finally { await r.cleanup(); }
});

test('不是管理员看不到也用不了维护操作，直接请求也不成功（AC10）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { capacity: 5, now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await page.goto('/admin.html');
    await expect(page).toHaveURL(/\/admin-login\.html$/);
    await expect(page.getByRole('button', { name: '新增会议室' })).toHaveCount(0);
    const req = page.request;
    for (const res of [
      await req.get('/api/admin/rooms'),
      await req.post('/api/admin/rooms', { data: { name: uniqueName(), capacity: 3 } }),
      await req.put(`/api/admin/rooms/${r.room.id}`, { data: { name: uniqueName(), capacity: 3 } }),
      await req.delete(`/api/admin/rooms/${r.room.id}`, { data: {} }),
    ]) {
      expect(res.status()).toBe(401);
      expect((await res.json()).error.code).toBe('NOT_ADMIN');
    }
    const room = (await schedule(req, TODAY)).rooms.find((x) => x.id === r.room.id);
    expect(room).toEqual({ id: r.room.id, name: r.room.name, capacity: 5 });
    await context.close();
  } finally { await r.cleanup(); }
});

test('同一浏览器再次进入不需口令；退出管理或关闭浏览器后需要重新输入，旧状态直接请求也不成功（AC22）', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    await login(page);
    await page.getByRole('link', { name: '看日程' }).click();
    await page.getByRole('link', { name: '会议室管理' }).click();
    await expect(page).toHaveURL(/\/admin\.html$/);
    await expect(page.getByRole('button', { name: '新增会议室' })).toBeVisible();

    // 模拟关闭浏览器再打开：只带回持久的设备 Cookie
    const persistent = (await context.cookies()).filter((c) => c.expires > 0);
    expect(persistent.map((c) => c.name)).toEqual(['mr_device']);
    const reopened = await newDevice(browser, testInfo, NOW);
    await reopened.context.addCookies(persistent);
    await reopened.page.goto('/admin.html');
    await expect(reopened.page).toHaveURL(/\/admin-login\.html$/);
    await reopened.context.close();

    // 退出管理
    const adminCookie = (await context.cookies()).find((c) => c.name === 'mr_admin');
    await page.getByRole('button', { name: '退出管理' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin.html');
    await expect(page).toHaveURL(/\/admin-login\.html$/);
    // 旧的管理状态直接请求也不成功
    const stale = await apiClient(testInfo, NOW);
    const res = await stale.put(`/api/admin/rooms/${r.room.id}`, { data: { name: uniqueName(), capacity: 2 }, headers: { Cookie: `mr_admin=${adminCookie.value}` } });
    expect(res.status()).toBe(401);
    await stale.dispose();
    await context.close();
  } finally { await r.cleanup(); }
});

test('连续输错 5 次后 5 分钟内不能再试，输对或直接提交也不行；5 分钟后输对可以进入（AC23）', async ({ browser }, testInfo) => {
  const T0 = '2105-11-08T10:20:00+08:00';
  const { page, context } = await newDevice(browser, testInfo, T0);
  await page.goto('/admin-login.html');
  for (let i = 1; i <= 5; i++) {
    await page.getByLabel('管理员口令').fill('wrong-' + i);
    await page.getByRole('button', { name: '进入管理' }).click();
    if (i < 5) await expect(page.getByRole('alert')).toContainText('口令不对，请重新输入');
  }
  await expect(page.getByRole('alert')).toContainText('连续输错 5 次，请 5 分钟后再试');
  await expect(page.getByLabel('管理员口令')).toBeDisabled();
  await expect(page.getByRole('button', { name: '进入管理' })).toBeDisabled();
  const direct = await page.request.post('/api/admin/session', { data: { password: ADMIN_PW } });
  expect(direct.status()).toBe(429);
  await page.reload();
  await expect(page.getByLabel('管理员口令')).toBeDisabled();

  // 4 分 59 秒后仍不行
  const device = (await context.cookies()).filter((c) => c.name === 'mr_device');
  const almost = await page.request.post('/api/admin/session', { data: { password: ADMIN_PW }, headers: clockHeaders('2105-11-08T10:24:59+08:00') });
  expect(almost.status()).toBe(429);

  // 5 分钟后同一设备输对可以进入
  const later = await newDevice(browser, testInfo, '2105-11-08T10:25:01+08:00');
  await later.context.addCookies(device);
  await later.page.goto('/admin-login.html');
  await expect(later.page.getByLabel('管理员口令')).toBeEnabled();
  await later.page.getByLabel('管理员口令').fill(ADMIN_PW);
  await later.page.getByRole('button', { name: '进入管理' }).click();
  await expect(later.page).toHaveURL(/\/admin\.html$/);
  await later.page.getByRole('button', { name: '退出管理' }).click();
  await later.context.close();
  await context.close();
});
