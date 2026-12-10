import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  officeNow, toMin, fmtMin, isValidDate, isValidStart, isValidEnd,
  isSlotPast, hasStarted, addDays, parseTestNow, DAY_START, DAY_END, STEP,
} from '../../src/time.js';

const TZ = 'Asia/Shanghai';

test('格常量：08:00–20:00，每 30 分钟', () => {
  assert.equal(DAY_START, 480);
  assert.equal(DAY_END, 1200);
  assert.equal(STEP, 30);
});

test('officeNow 按办公室时区换算（服务器 UTC，日期翻转）', () => {
  // UTC 2026-12-09 16:30 = 上海 2026-12-10 00:30
  assert.deepEqual(officeNow(new Date('2026-12-09T16:30:00Z'), TZ), { date: '2026-12-10', time: '00:30', minute: 30 });
  assert.deepEqual(officeNow(new Date('2026-12-10T06:10:59Z'), TZ), { date: '2026-12-10', time: '14:10', minute: 850 });
  assert.deepEqual(officeNow(new Date('2026-12-10T15:59:00Z'), TZ), { date: '2026-12-10', time: '23:59', minute: 1439 });
  assert.deepEqual(officeNow(new Date('2026-12-10T00:00:00Z'), 'UTC'), { date: '2026-12-10', time: '00:00', minute: 0 });
});

test('toMin / fmtMin', () => {
  assert.equal(toMin('08:00'), 480);
  assert.equal(toMin('20:00'), 1200);
  assert.equal(toMin('09:15'), 555);
  assert.equal(toMin('8:00'), null);
  assert.equal(toMin('24:00'), null);
  assert.equal(toMin('12:60'), null);
  assert.equal(toMin(''), null);
  assert.equal(toMin(900), null);
  assert.equal(fmtMin(480), '08:00');
  assert.equal(fmtMin(1170), '19:30');
});

test('格边界：开始 08:00–19:30，结束 08:30–20:00，30 分钟倍数', () => {
  assert.equal(isValidStart(toMin('07:30')), false);
  assert.equal(isValidStart(toMin('08:00')), true);
  assert.equal(isValidStart(toMin('09:15')), false);
  assert.equal(isValidStart(toMin('19:30')), true);
  assert.equal(isValidStart(toMin('20:00')), false);
  assert.equal(isValidEnd(toMin('08:00')), false);
  assert.equal(isValidEnd(toMin('08:30')), true);
  assert.equal(isValidEnd(toMin('20:00')), true);
  assert.equal(isValidEnd(toMin('20:30')), false);
  assert.equal(isValidEnd(toMin('09:15')), false);
  assert.equal(isValidStart(null), false);
});

test('日期格式与范围', () => {
  assert.equal(isValidDate('2026-12-10'), true);
  assert.equal(isValidDate('2000-01-01'), true);
  assert.equal(isValidDate('9999-12-31'), true);
  assert.equal(isValidDate('1999-12-31'), false);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2026-2-3'), false);
  assert.equal(isValidDate('abc'), false);
  assert.equal(isValidDate(20261210), false);
});

test('addDays 跨月跨年', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('已过去的格：14:10 时 13:30 已过去、14:00 不算', () => {
  const now = { date: '2026-12-10', minute: 850 };
  assert.equal(isSlotPast('2026-12-10', toMin('13:30'), now), true);
  assert.equal(isSlotPast('2026-12-10', toMin('14:00'), now), false);
  assert.equal(isSlotPast('2026-12-09', toMin('19:30'), now), true);
  assert.equal(isSlotPast('2026-12-11', toMin('08:00'), now), false);
  // 14:30 整：14:00 那一格结束不晚于现在，算已过去
  assert.equal(isSlotPast('2026-12-10', toMin('14:00'), { date: '2026-12-10', minute: 870 }), true);
});

test('已开始：开始时间等于现在算已开始；进行中的不算未来预订', () => {
  const now = { date: '2026-12-10', minute: 840 };
  assert.equal(hasStarted('2026-12-10', 840, now), true);
  assert.equal(hasStarted('2026-12-10', 870, now), false);
  assert.equal(hasStarted('2026-12-10', 810, now), true); // 进行中
  assert.equal(hasStarted('2026-12-09', 1170, now), true);
  assert.equal(hasStarted('2026-12-11', 480, now), false);
});

test('parseTestNow 只接受带时区的 ISO 8601', () => {
  assert.equal(parseTestNow('2101-03-15T14:10:00+08:00').toISOString(), '2101-03-15T06:10:00.000Z');
  assert.equal(parseTestNow('2101-03-15T06:10:00Z').toISOString(), '2101-03-15T06:10:00.000Z');
  assert.equal(parseTestNow('2101-03-15T14:10:00'), null);
  assert.equal(parseTestNow('garbage'), null);
  assert.equal(parseTestNow(undefined), null);
});
