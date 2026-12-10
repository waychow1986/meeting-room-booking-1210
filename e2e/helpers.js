// 端到端公共部分：每个用例自建会议室、自己清理；每个浏览器上下文就是一台“设备”。
import { randomBytes } from 'node:crypto';
import { request as pwRequest, expect } from '@playwright/test';

export const ADMIN_PW = process.env.AIDH_SECRET_ADMIN_PASSWORD;
const CLOCK_TOKEN = process.env.AIDH_SECRET_TEST_CLOCK_TOKEN;
if (!ADMIN_PW || !CLOCK_TOKEN) {
  throw new Error('端到端用例需要环境变量 AIDH_SECRET_ADMIN_PASSWORD 与 AIDH_SECRET_TEST_CLOCK_TOKEN');
}

export const uniqueName = (prefix = 'e2e-') => prefix + randomBytes(4).toString('hex');

/** 测试时钟请求头：让服务把 iso 当作“现在”。 */
export const clockHeaders = (iso) => ({ 'X-Test-Clock-Token': CLOCK_TOKEN, 'X-Test-Now': iso });

/** 办公室时区下某时刻的 now 对象，用于断言测试时钟已生效。 */
export function expectedNow(iso) {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  return { date: iso.slice(0, 10), time: `${m[1]}:${m[2]}`, minute: Number(m[1]) * 60 + Number(m[2]) };
}

const USE_KEYS = ['viewport', 'isMobile', 'hasTouch', 'deviceScaleFactor', 'baseURL', 'locale', 'timezoneId'];

/** 新的“设备”：独立 Cookie 的浏览器上下文，所有请求都带测试时钟。 */
export async function newDevice(browser, testInfo, now) {
  const use = testInfo.project.use;
  const opts = {};
  for (const k of USE_KEYS) if (use[k] !== undefined) opts[k] = use[k];
  const context = await browser.newContext({ ...opts, extraHTTPHeaders: now ? clockHeaders(now) : {} });
  const page = await context.newPage();
  return { context, page };
}

/** 只带接口的客户端（同样有自己的 Cookie）。 */
export async function apiClient(testInfo, now) {
  return pwRequest.newContext({ baseURL: testInfo.project.use.baseURL, extraHTTPHeaders: now ? clockHeaders(now) : {} });
}

export async function adminClient(testInfo, now) {
  const api = await apiClient(testInfo, now);
  const r = await api.post('/api/admin/session', { data: { password: ADMIN_PW } });
  expect(r.status(), '管理员口令登录').toBe(204);
  return api;
}

/**
 * 新建本用例专用的会议室。返回 { room, admin, cleanup }。
 * 清理：用远期“现在”删除会议室（过去与已开始的预订不阻止删除）。
 */
export async function createRoom(testInfo, { name = uniqueName(), capacity = 8, now } = {}) {
  const admin = await adminClient(testInfo, now);
  const r = await admin.post('/api/admin/rooms', { data: { name, capacity } });
  expect(r.status(), '新建会议室').toBe(201);
  const room = (await r.json()).room;
  return {
    room,
    admin,
    async cleanup() {
      const later = await adminClient(testInfo, '2999-12-31T21:00:00+08:00');
      await later.delete(`/api/admin/rooms/${room.id}`, { data: {} });
      await later.dispose();
      await admin.dispose();
    },
  };
}

/** 用接口预订（以某个 APIRequestContext 或页面的 request 作为设备）。 */
export async function apiBook(req, body) {
  const r = await req.post('/api/bookings', { data: { topic: '会议', booker: '某人', ...body } });
  return { status: r.status(), body: await r.json() };
}

export async function schedule(req, date) {
  const r = await req.get('/api/schedule?date=' + date);
  expect(r.status()).toBe(200);
  return r.json();
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** 与页面一致的日期标签：“3月15日 周四”。 */
export function dateLabel(d) {
  const [y, m, day] = d.split('-').map(Number);
  return `${m}月${day}日 ${WEEK[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]}`;
}

/** 页面里当前可见的那一份（桌面网格或手机列表）。 */
export const visible = (locator) => locator.locator('visible=true');
