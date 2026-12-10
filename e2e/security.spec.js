// AC24（页面部分）与信任边界：用户内容只当文字显示；出错提示不含内部细节；安全响应头。
import { test, expect } from '@playwright/test';
import { newDevice, createRoom, apiBook } from './helpers.js';

const NOW = '2107-01-20T09:00:00+08:00';
const DAY = '2107-01-21';

test('主题与预订人里的 HTML 原样显示为文字、不执行', async ({ browser }, testInfo) => {
  const r = await createRoom(testInfo, { now: NOW });
  try {
    const { page, context } = await newDevice(browser, testInfo, NOW);
    let dialogs = 0;
    page.on('dialog', async (d) => { dialogs++; await d.dismiss(); });
    const topic = '<img src=x onerror=alert(1)>';
    const booker = '<b>坏</b>"\'&';
    expect((await apiBook(page.request, { roomId: r.room.id, date: DAY, start: '10:00', end: '11:00', topic, booker })).status).toBe(201);
    await page.goto(`/?date=${DAY}`);
    const block = page.getByRole('button', { name: `${topic}，${booker}，10:00–11:00，我订的`, exact: true });
    await expect(block).toBeVisible();
    await expect(block).toContainText(topic);
    await block.click();
    await expect(page.getByRole('dialog')).toContainText(booker);
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await page.locator('main b', { hasText: '坏' }).filter({ hasNotText: '"' }).count()).toBe(0);
    expect(dialogs).toBe(0);
    await context.close();
  } finally { await r.cleanup(); }
});

test('出错提示不含内部细节；响应带安全头', async ({ request }) => {
  const page = await request.get('/');
  expect(page.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(page.headers()['x-content-type-options']).toBe('nosniff');
  expect(page.headers()['referrer-policy']).toBe('same-origin');
  const bodies = [
    await request.post('/api/bookings', { data: '{bad json', headers: { 'Content-Type': 'application/json' } }),
    await request.post('/api/bookings', { data: 'a=1', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }),
    await request.post('/api/bookings', { data: { roomId: 'x' } }),
    await request.get('/api/schedule?date=2026-02-30'),
    await request.post('/api/bookings/abc/cancel', { data: {} }),
    await request.post('/api/admin/session', { data: { password: 123 } }),
  ];
  for (const res of bodies) {
    expect(res.status()).toBeGreaterThanOrEqual(400);
    const msg = (await res.json()).error.message;
    expect(msg).toBeTruthy();
    expect(msg).not.toMatch(/SQL|select|insert|Error|exception|stack|at \w+ \(|JSON|Unexpected|token/i);
  }
});
