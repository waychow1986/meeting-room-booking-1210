// 时间相关纯函数：办公室本地时间的“现在”、格边界、已过去/已开始判定。
export const DAY_START = 8 * 60;
export const DAY_END = 20 * 60;
export const STEP = 30;

const formatters = new Map();
function formatterFor(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** 某一时刻在办公室时区的日期与当天分钟。 */
export function officeNow(instant, tz) {
  const parts = Object.fromEntries(formatterFor(tz).formatToParts(instant).map((p) => [p.type, p.value]));
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: fmtMin(minute), minute };
}

export function toMin(s) {
  if (typeof s !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function fmtMin(m) {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function isValidStart(m) {
  return Number.isInteger(m) && m >= DAY_START && m <= DAY_END - STEP && m % STEP === 0;
}

export function isValidEnd(m) {
  return Number.isInteger(m) && m >= DAY_START + STEP && m <= DAY_END && m % STEP === 0;
}

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  if (s < '2000-01-01' || s > '9999-12-31') return false;
  const [y, mo, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function addDays(s, n) {
  const [y, mo, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** 开始于 startMin 的那一格已经结束（结束时间不晚于现在）。 */
export function isSlotPast(date, startMin, now) {
  if (date !== now.date) return date < now.date;
  return startMin + STEP <= now.minute;
}

/** 开始时间不晚于现在。 */
export function hasStarted(date, startMin, now) {
  if (date !== now.date) return date < now.date;
  return startMin <= now.minute;
}

/** 测试时钟：只接受带时区（Z 或 ±HH:MM）的 ISO 8601 时刻。 */
export function parseTestNow(s) {
  if (typeof s !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(s)) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
