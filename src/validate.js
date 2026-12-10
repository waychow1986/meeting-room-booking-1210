// 输入校验：预订与会议室。返回 { ok, value } 或 { ok:false, fields, message }。
import { toMin, isValidDate, isValidStart, isValidEnd } from './time.js';

export const TOPIC_MAX = 50;
export const BOOKER_MAX = 20;
export const ROOM_NAME_MAX = 20;
export const CAPACITY_MAX = 999;

export const charLen = (s) => [...s].length;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function textField(v, max) {
  if (v === undefined || v === null) return { error: 'REQUIRED' };
  if (typeof v !== 'string') return { error: 'INVALID' };
  const t = v.trim();
  if (!t) return { error: 'REQUIRED' };
  if (charLen(t) > max) return { error: 'TOO_LONG' };
  return { value: t };
}

const LABEL = { roomId: '会议室', date: '日期', start: '开始时间', end: '结束时间', topic: '会议主题', booker: '预订人' };

function bookingMessage(fields) {
  const missing = ['topic', 'booker'].filter((k) => fields[k] === 'REQUIRED').map((k) => LABEL[k]);
  const parts = [];
  if (missing.length) parts.push(`还缺少：${missing.join('、')}。`);
  if (fields.topic === 'TOO_LONG') parts.push(`会议主题最多 ${TOPIC_MAX} 个字。`);
  if (fields.booker === 'TOO_LONG') parts.push(`预订人名字最多 ${BOOKER_MAX} 个字。`);
  if (fields.end === 'END_NOT_AFTER_START') parts.push('结束时间必须晚于开始时间。');
  if (fields.start === 'INVALID_TIME' || fields.end === 'INVALID_TIME') parts.push('开始和结束时间只能选 08:00–20:00 之间的整点或半点。');
  if (fields.date === 'INVALID_DATE') parts.push('日期不对。');
  const other = Object.keys(fields).filter((k) => fields[k] === 'INVALID').map((k) => LABEL[k]);
  if (other.length) parts.push(`填写的内容不对：${other.join('、')}。`);
  return parts.join('');
}

export function validateBooking(body) {
  if (!isPlainObject(body)) return { ok: false, fields: {}, message: '请求内容不对。' };
  const fields = {};
  const value = {};
  if (Number.isSafeInteger(body.roomId) && body.roomId > 0) value.roomId = body.roomId;
  else fields.roomId = 'INVALID';
  if (isValidDate(body.date)) value.date = body.date;
  else fields.date = 'INVALID_DATE';
  const s = toMin(body.start);
  const e = toMin(body.end);
  if (isValidStart(s)) value.startMin = s; else fields.start = 'INVALID_TIME';
  if (isValidEnd(e)) value.endMin = e; else fields.end = 'INVALID_TIME';
  if (!fields.start && !fields.end && e <= s) fields.end = 'END_NOT_AFTER_START';
  for (const [k, max] of [['topic', TOPIC_MAX], ['booker', BOOKER_MAX]]) {
    const r = textField(body[k], max);
    if (r.error) fields[k] = r.error; else value[k] = r.value;
  }
  if (Object.keys(fields).length) return { ok: false, fields, message: bookingMessage(fields) };
  return { ok: true, value };
}

function parseCapacity(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

export function validateRoom(body) {
  if (!isPlainObject(body)) return { ok: false, fields: {}, message: '请求内容不对。' };
  const fields = {};
  const value = {};
  const n = textField(body.name, ROOM_NAME_MAX);
  if (n.error) fields.name = n.error === 'INVALID' ? 'REQUIRED' : n.error; else value.name = n.value;
  const c = parseCapacity(body.capacity);
  if (c !== null && c >= 1 && c <= CAPACITY_MAX) value.capacity = c; else fields.capacity = 'INVALID_CAPACITY';
  if (Object.keys(fields).length) {
    const parts = [];
    if (fields.name === 'REQUIRED') parts.push('请填写名称。');
    if (fields.name === 'TOO_LONG') parts.push(`名称最多 ${ROOM_NAME_MAX} 个字。`);
    if (fields.capacity) parts.push('能坐几个人要填 1–999 的整数。');
    return { ok: false, fields, message: parts.join('') };
  }
  return { ok: true, value };
}
