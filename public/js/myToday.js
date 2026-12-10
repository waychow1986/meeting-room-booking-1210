// 首页顶部“我今天的预订”这块的 HTML（纯函数，不访问 document，可在 Node 中单元测试）。
import { esc, dateLabel } from './common.js';

/** 超过这么多条时先折叠，其余点“展开其余 N 条”。 */
export const MT_FOLD = 4;

function itemHtml(b, hidden) {
  const range = `${b.start}–${b.end}`;
  const label = `${b.roomName} ${range} ${b.topic}${b.started ? ' 进行中' : ''}，在日程表中查看`;
  return `<li${hidden ? ' hidden' : ''}><button type="button" class="mt-item" data-jump-id="${Number(b.id)}" aria-label="${esc(label)}" title="${esc(b.topic)}">`
    + '<span class="mt-main">'
    + `<span class="mt-line"><span class="mt-time">${esc(range)}</span><span class="mt-room">${esc(b.roomName)}</span>${b.started ? '<span class="live-tag">进行中</span>' : ''}</span>`
    + `<span class="mt-topic">${esc(b.topic)}</span>`
    + '</span><span class="mt-go" aria-hidden="true">在表中查看 ›</span><span class="mt-chev" aria-hidden="true">›</span></button></li>';
}

/**
 * 返回这块的 HTML；items 为空或不是数组时返回 ''（不显示这块）。
 * today：今天；date：正在看的日期；items：GET /api/schedule 的 myToday；expanded：是否已展开。
 */
export function myTodayHtml({ today, date, items, expanded }) {
  if (!Array.isArray(items) || items.length === 0) return '';
  let sub = `${dateLabel(today)} · ${items.length} 条还没结束`;
  if (date && date !== today) sub += ` · 你正在看 ${dateLabel(date)}，点一条回到今天的日程`;
  let h = '<section class="my-today" aria-labelledby="mtTitle"><div class="mt-head">'
    + `<h2 id="mtTitle">我今天的预订</h2><span class="mt-sub">${esc(sub)}</span></div><ul class="mt-list">`;
  items.forEach((b, i) => { h += itemHtml(b, !expanded && i >= MT_FOLD); });
  h += '</ul>';
  if (items.length > MT_FOLD) {
    const text = expanded ? '收起' : `展开其余 ${items.length - MT_FOLD} 条`;
    h += `<div class="mt-more"><button type="button" class="btn sm" data-mt-toggle aria-expanded="${Boolean(expanded)}">${text}</button></div>`;
  }
  return h + '</section>';
}
