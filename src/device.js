// 设备 Cookie：服务端下发 128 位随机值，只保存其摘要。
import { sha256, randomHex } from './security.js';

export const DEVICE_COOKIE = 'mr_device';
export const ADMIN_COOKIE = 'mr_admin';
const TEN_YEARS = 10 * 365 * 24 * 3600;

export const isHttps = (request) => String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';

export function ensureDevice(request, reply) {
  let v = request.cookies?.[DEVICE_COOKIE];
  if (typeof v !== 'string' || !/^[0-9a-f]{32}$/.test(v)) {
    v = randomHex(16);
    reply.setCookie(DEVICE_COOKIE, v, {
      path: '/', httpOnly: true, sameSite: 'strict', maxAge: TEN_YEARS, secure: isHttps(request),
    });
  }
  return sha256(v);
}
