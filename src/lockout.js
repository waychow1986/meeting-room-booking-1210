// 口令连续输错的暂停：进程内存，按设备摘要计。第 5 次错误起暂停 5 分钟，暂停结束后次数清零。
export const MAX_FAILURES = 5;
export const LOCK_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 10000;

export function createLockout() {
  const map = new Map();

  function current(key, nowMs) {
    const e = map.get(key);
    if (!e) return { failures: 0, lockedUntil: 0 };
    if (e.lockedUntil && e.lockedUntil <= nowMs) { map.delete(key); return { failures: 0, lockedUntil: 0 }; }
    return e;
  }

  return {
    status(key, nowMs) {
      const e = current(key, nowMs);
      const locked = e.lockedUntil > nowMs;
      return { locked, retryAfterSeconds: locked ? Math.ceil((e.lockedUntil - nowMs) / 1000) : 0, failures: e.failures };
    },
    fail(key, nowMs) {
      const e = { ...current(key, nowMs) };
      e.failures += 1;
      if (e.failures >= MAX_FAILURES) e.lockedUntil = nowMs + LOCK_MS;
      if (map.size >= MAX_ENTRIES && !map.has(key)) {
        for (const [k, v] of map) if (!v.lockedUntil || v.lockedUntil <= nowMs) map.delete(k);
        if (map.size >= MAX_ENTRIES) map.delete(map.keys().next().value);
      }
      map.set(key, e);
      return this.status(key, nowMs);
    },
    reset(key) { map.delete(key); },
  };
}
