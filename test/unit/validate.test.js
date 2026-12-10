import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBooking, validateRoom, charLen } from '../../src/validate.js';

const ok = { roomId: 1, date: '2026-12-10', start: '14:00', end: '15:00', topic: '周会', booker: '张三' };

test('码点计数：汉字、表情各算 1 个字', () => {
  assert.equal(charLen('会议'), 2);
  assert.equal(charLen('😀a'), 2);
});

test('合法预订去掉前后空白', () => {
  const r = validateBooking({ ...ok, topic: '  周会 ', booker: ' 张三 ' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { roomId: 1, date: '2026-12-10', startMin: 840, endMin: 900, topic: '周会', booker: '张三' });
});

test('缺主题与预订人（含只有空白）一起报告', () => {
  const r = validateBooking({ ...ok, topic: '   ', booker: undefined });
  assert.equal(r.ok, false);
  assert.deepEqual(r.fields, { topic: 'REQUIRED', booker: 'REQUIRED' });
  assert.match(r.message, /^还缺少：会议主题、预订人/);
});

test('字数 50/51、20/21（含表情）', () => {
  assert.equal(validateBooking({ ...ok, topic: '字'.repeat(50), booker: '名'.repeat(20) }).ok, true);
  assert.equal(validateBooking({ ...ok, topic: '😀'.repeat(50) }).ok, true);
  const r = validateBooking({ ...ok, topic: '字'.repeat(51), booker: '名'.repeat(21) });
  assert.deepEqual(r.fields, { topic: 'TOO_LONG', booker: 'TOO_LONG' });
});

test('时间与日期', () => {
  assert.deepEqual(validateBooking({ ...ok, start: '09:15' }).fields, { start: 'INVALID_TIME' });
  assert.deepEqual(validateBooking({ ...ok, start: '07:30' }).fields, { start: 'INVALID_TIME' });
  assert.deepEqual(validateBooking({ ...ok, end: '20:30' }).fields, { end: 'INVALID_TIME' });
  assert.deepEqual(validateBooking({ ...ok, start: '20:00', end: '20:00' }).fields, { start: 'INVALID_TIME' });
  assert.deepEqual(validateBooking({ ...ok, start: '15:00', end: '15:00' }).fields, { end: 'END_NOT_AFTER_START' });
  assert.deepEqual(validateBooking({ ...ok, start: '15:00', end: '14:30' }).fields, { end: 'END_NOT_AFTER_START' });
  assert.deepEqual(validateBooking({ ...ok, date: '2026-13-01' }).fields, { date: 'INVALID_DATE' });
  assert.equal(validateBooking({ ...ok, start: '08:00', end: '20:00' }).ok, true);
  assert.match(validateBooking({ ...ok, start: '15:00', end: '15:00' }).message, /结束时间必须晚于开始时间/);
});

test('类型不对', () => {
  assert.deepEqual(validateBooking({ ...ok, roomId: '1' }).fields, { roomId: 'INVALID' });
  assert.deepEqual(validateBooking({ ...ok, roomId: 1.5 }).fields, { roomId: 'INVALID' });
  assert.deepEqual(validateBooking({ ...ok, topic: 12 }).fields, { topic: 'INVALID' });
  assert.equal(validateBooking(null).ok, false);
  assert.equal(validateBooking([]).ok, false);
});

test('会议室：名称 1–20 字，去前后空白', () => {
  assert.deepEqual(validateRoom({ name: ' 大会议室 ', capacity: 20 }).value, { name: '大会议室', capacity: 20 });
  assert.equal(validateRoom({ name: '名'.repeat(20), capacity: 1 }).ok, true);
  assert.deepEqual(validateRoom({ name: '名'.repeat(21), capacity: 1 }).fields, { name: 'TOO_LONG' });
  assert.deepEqual(validateRoom({ name: '  ', capacity: 1 }).fields, { name: 'REQUIRED' });
  assert.deepEqual(validateRoom({ capacity: 1 }).fields, { name: 'REQUIRED' });
});

test('会议室：能坐几个人 1–999 的整数', () => {
  for (const c of [1, 999, '12', ' 8 ']) assert.equal(validateRoom({ name: 'a', capacity: c }).ok, true, String(c));
  for (const c of [0, 1000, 1.5, -1, 'abc', '', '1.5', '-1', null, undefined, '1e2', true])
    assert.deepEqual(validateRoom({ name: 'a', capacity: c }).fields, { capacity: 'INVALID_CAPACITY' }, String(c));
  assert.equal(validateRoom({ name: 'a', capacity: '12' }).value.capacity, 12);
});
