// 每个请求的“现在”。只有服务端配置了测试时钟令牌、且请求头令牌相符时才采用 X-Test-Now。
import { officeNow, parseTestNow } from './time.js';
import { safeEqual } from './security.js';

export function resolveNow({ clock, timeZone, testClockToken }, headers) {
  const real = clock();
  let instant = real;
  if (testClockToken) {
    const token = headers['x-test-clock-token'];
    if (typeof token === 'string' && safeEqual(token, testClockToken)) {
      const t = parseTestNow(headers['x-test-now']);
      if (t) instant = t;
    }
  }
  return { real, instant, office: officeNow(instant, timeZone) };
}
