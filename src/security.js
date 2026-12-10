// 摘要与常量时间比较。
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');
export const randomHex = (bytes) => randomBytes(bytes).toString('hex');

/** 常量时间比较两个字符串（先取摘要，长度一致）。 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}
