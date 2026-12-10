// 首页“我今天的预订”这块的 HTML（public/js/myToday.js，编码计划 3.1、3.2、5.1）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { myTodayHtml, MT_FOLD } from '../../public/js/myToday.js';

const TODAY = '2007-03-15'; // 周四
const item = (id, over = {}) => ({
  id, roomId: 1, roomName: '大会议室', start: '10:00', end: '11:00', topic: '周会' + id, started: false, ...over,
});
const lis = (h) => [...h.matchAll(/<li( hidden)?>/g)].map((m) => Boolean(m[1]));

test('没有条目时返回空串', () => {
  for (const items of [[], undefined, null, 'x', {}]) {
    assert.equal(myTodayHtml({ today: TODAY, date: TODAY, items, expanded: false }), '');
  }
});

test('两条：区域、标题、标题行、每条的时间段/会议室/主题与跳转 id，没有展开按钮', () => {
  const h = myTodayHtml({
    today: TODAY, date: TODAY, expanded: false,
    items: [item(7, { roomName: '小会议室 B', start: '09:30', end: '10:00', topic: '站会' }), item(3, { start: '14:00', end: '15:30', topic: '评审' })],
  });
  assert.match(h, /<section class="my-today" aria-labelledby="mtTitle">/);
  assert.match(h, /<h2 id="mtTitle">我今天的预订<\/h2>/);
  assert.match(h, /<span class="mt-sub">3月15日 周四 · 2 条还没结束<\/span>/);
  assert.doesNotMatch(h, /你正在看/);
  const i7 = h.indexOf('data-jump-id="7"');
  const i3 = h.indexOf('data-jump-id="3"');
  assert.ok(i7 > 0 && i3 > i7, '按给定顺序');
  assert.match(h, /<span class="mt-time">09:30–10:00<\/span><span class="mt-room">小会议室 B<\/span><\/span><span class="mt-topic">站会<\/span>/);
  assert.match(h, /<span class="mt-time">14:00–15:30<\/span><span class="mt-room">大会议室<\/span><\/span><span class="mt-topic">评审<\/span>/);
  assert.match(h, /aria-label="小会议室 B 09:30–10:00 站会，在日程表中查看"/);
  assert.match(h, /title="站会"/);
  assert.match(h, /在表中查看 ›/);
  assert.doesNotMatch(h, /data-mt-toggle/);
  assert.deepEqual(lis(h), [false, false]);
});

test('进行中的条目带“进行中”标记，读屏名称含“进行中”', () => {
  const h = myTodayHtml({ today: TODAY, date: TODAY, expanded: false, items: [item(1, { started: true, topic: 'A' }), item(2, { topic: 'B' })] });
  const [a, b] = h.split('data-jump-id="2"');
  assert.match(a, /<span class="live-tag">进行中<\/span>/);
  assert.match(a, /aria-label="大会议室 10:00–11:00 A 进行中，在日程表中查看"/);
  assert.doesNotMatch(b, /live-tag/);
  assert.match(b, /aria-label="大会议室 10:00–11:00 B，在日程表中查看"/);
});

test('看别的日期时标题行提示“你正在看 X，点一条回到今天的日程”', () => {
  const h = myTodayHtml({ today: TODAY, date: '2007-03-16', expanded: false, items: [item(1)] });
  assert.match(h, /<span class="mt-sub">3月15日 周四 · 1 条还没结束 · 你正在看 3月16日 周五，点一条回到今天的日程<\/span>/);
});

test('超过 4 条时折叠：第 5 条起隐藏，“展开其余 N 条”/“收起”', () => {
  assert.equal(MT_FOLD, 4);
  const five = [1, 2, 3, 4, 5].map((i) => item(i));
  let h = myTodayHtml({ today: TODAY, date: TODAY, expanded: false, items: five });
  assert.match(h, /5 条还没结束/);
  assert.deepEqual(lis(h), [false, false, false, false, true]);
  assert.match(h, /<button type="button" class="btn sm" data-mt-toggle aria-expanded="false">展开其余 1 条<\/button>/);
  h = myTodayHtml({ today: TODAY, date: TODAY, expanded: true, items: five });
  assert.deepEqual(lis(h), [false, false, false, false, false]);
  assert.match(h, /<button type="button" class="btn sm" data-mt-toggle aria-expanded="true">收起<\/button>/);
  const seven = [1, 2, 3, 4, 5, 6, 7].map((i) => item(i));
  assert.match(myTodayHtml({ today: TODAY, date: TODAY, expanded: false, items: seven }), />展开其余 3 条</);
  h = myTodayHtml({ today: TODAY, date: TODAY, expanded: false, items: five.slice(0, 4) });
  assert.doesNotMatch(h, /data-mt-toggle/);
  assert.deepEqual(lis(h), [false, false, false, false]);
});

test('用户内容按文字转义', () => {
  const h = myTodayHtml({
    today: TODAY, date: TODAY, expanded: false,
    items: [item(1, { roomName: 'R"&<b>', topic: '<img src=x onerror=alert(1)> \'q\' & "d"' })],
  });
  assert.doesNotMatch(h, /<img/);
  assert.doesNotMatch(h, /<b>/);
  assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt; &#39;q&#39; &amp; &quot;d&quot;/);
  assert.match(h, /R&quot;&amp;&lt;b&gt;/);
});
