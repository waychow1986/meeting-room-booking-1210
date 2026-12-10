// 首页：某天的日程。桌面为网格，手机为“横向选会议室 + 时段列表”。
import {
  $, api, esc, fmt, toMin, dateLabel, addDays, isDate, param, toast, openDialog, closeDialog,
  STEP, DAY_START, DAY_END,
} from './common.js';
import { myTodayHtml } from './myToday.js';

const SLOTS = [];
for (let t = DAY_START; t < DAY_END; t += STEP) SLOTS.push(t);

let data = null; // GET /api/schedule 的结果
let curRoom = null; // 手机视图选中的会议室 id
let mtExpanded = false; // “我今天的预订”是否已展开
let loadSeq = 0; // 只采用最后一次取数的结果
let hlTimer;

let viewDate = param('date');
const mobileMq = matchMedia('(max-width: 640px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function link(d) { return '/?date=' + d; }

function isPastSlot(m) {
  if (data.date !== data.now.date) return data.date < data.now.date;
  return m + STEP <= data.now.minute;
}
function isNowRow(m) { return data.date === data.now.date && m <= data.now.minute && data.now.minute < m + STEP; }
function bookingAt(roomId, m) {
  return data.bookings.find((b) => b.roomId === roomId && toMin(b.start) <= m && m < toMin(b.end)) || null;
}
function hasEnded(b) { return b.date < data.now.date || (b.date === data.now.date && toMin(b.end) <= data.now.minute); }
function bookingLabel(b) { return `${b.topic}，${b.booker}，${b.start}–${b.end}${b.mine ? '，我订的' : ''}`; }
function bookUrl(roomId, m) { return `/book.html?room=${roomId}&date=${data.date}&start=${fmt(m)}`; }

function renderHeader() {
  const title = dateLabel(data.date);
  const isToday = data.date === data.today;
  $('dateTitle').innerHTML = esc(title) + (isToday ? ' <span class="today-tag">今天</span>' : '');
  document.title = `会议室预订 · ${title}`;
  $('prevDay').href = link(addDays(data.date, -1));
  $('nextDay').href = link(addDays(data.date, 1));
  $('todayBtn').href = link(data.today);
  $('todayBtn').toggleAttribute('aria-current', isToday);
  $('datePick').value = data.date;
  $('bookBtn').href = data.isPast ? '/book.html' : '/book.html?date=' + data.date + (curRoom ? '&room=' + curRoom : '');
  $('pastNote').innerHTML = data.isPast
    ? '<div class="notice info small" role="status">这是过去的日期，只能查看，不能预订。</div>' : '';
}

function renderDesktop(rooms) {
  const title = dateLabel(data.date) + (data.date === data.today ? ' 今天' : '');
  let h = `<div class="desktop-view"><div class="grid-scroll"><table class="grid${rooms.length > 8 ? ' many' : ''}" aria-label="${esc(title)} 各会议室日程"><thead><tr><th class="tcol" scope="col">时间</th>`;
  for (const r of rooms) h += `<th scope="col">${esc(r.name)}<span class="cap">能坐 ${r.capacity} 人</span></th>`;
  h += '</tr></thead><tbody>';
  const skip = new Set();
  for (const m of SLOTS) {
    const nowRow = isNowRow(m);
    h += `<tr${nowRow ? ' class="now-row"' : ''}><th class="tcol" scope="row">${fmt(m)}${nowRow ? '<br><span class="now-tag">现在</span>' : ''}</th>`;
    for (const r of rooms) {
      if (skip.has(r.id + '-' + m)) continue;
      const b = bookingAt(r.id, m);
      if (b) {
        const startM = Math.max(toMin(b.start), m);
        const span = (toMin(b.end) - startM) / STEP;
        for (let k = 1; k < span; k++) skip.add(r.id + '-' + (m + k * STEP));
        const cls = `bk-card${b.mine ? ' mine' : ''}${hasEnded(b) ? ' past' : ''}${span === 1 ? ' short' : ''}`;
        h += `<td class="bk" rowspan="${span}"><button type="button" class="${cls}" data-booking-id="${b.id}" aria-label="${esc(bookingLabel(b))}" title="${esc(`${b.topic} · ${b.booker} · ${b.start}–${b.end}`)}">`
          + `<span class="t">${esc(b.topic)}</span><span class="w">${esc(b.booker)}${b.mine ? '<span class="mine-tag">我订的</span>' : ''} · ${b.start}–${b.end}</span></button></td>`;
      } else if (isPastSlot(m)) {
        h += '<td class="cell-past" title="已过去"><span class="sr-only">已过去</span></td>';
      } else {
        h += `<td><button type="button" class="cell-free" data-room-id="${r.id}" data-start="${fmt(m)}" aria-label="预订 ${esc(r.name)} ${fmt(m)}">＋ 预订 ${fmt(m)}</button></td>`;
      }
    }
    h += '</tr>';
  }
  return h + '</tbody></table></div></div>';
}

function renderMobile(rooms) {
  const room = rooms.find((r) => r.id === curRoom) || rooms[0];
  curRoom = room.id;
  let h = '<div class="mobile-view"><div class="room-tabs" role="tablist" aria-label="选择会议室">';
  for (const r of rooms) {
    const on = r.id === room.id;
    h += `<button type="button" role="tab" class="room-tab${on ? ' on' : ''}" aria-selected="${on}" data-pick-room="${r.id}" aria-label="${esc(r.name)} ${r.capacity}人">${esc(r.name)} <span class="cap">${r.capacity}人</span></button>`;
  }
  h += `</div><div class="slot-list" role="tabpanel" aria-label="${esc(room.name)} ${esc(dateLabel(data.date))} 的时段">`;
  for (let i = 0; i < SLOTS.length;) {
    const m = SLOTS[i];
    const b = bookingAt(room.id, m);
    const nowRow = isNowRow(m);
    if (b) {
      const end = toMin(b.end);
      h += `<div class="slot booked${b.mine ? ' mine' : ''}${nowRow ? ' now' : ''}" role="button" tabindex="0" data-booking-id="${b.id}" aria-label="${esc(bookingLabel(b))}">`
        + `<span class="time">${b.start}–${b.end}</span><span class="body"><div class="t">${esc(b.topic)}</div><div class="w">${esc(b.booker)}${b.mine ? ' <span class="mine-tag">我订的</span>' : ''}</div></span><span class="chev" aria-hidden="true">›</span></div>`;
      i += Math.max(1, (end - m) / STEP);
    } else if (isPastSlot(m)) {
      h += `<div class="slot past"><span class="time">${fmt(m)}–${fmt(m + STEP)}</span><span class="body">已过去</span></div>`;
      i++;
    } else {
      h += `<div class="slot free${nowRow ? ' now' : ''}"><span class="time">${fmt(m)}–${fmt(m + STEP)}</span><span class="body">空着${nowRow ? ' · 正在进行的这一格' : ''}</span>`
        + `<button type="button" class="btn sm primary" data-room-id="${room.id}" data-start="${fmt(m)}" aria-label="预订 ${esc(room.name)} ${fmt(m)}">预订</button></div>`;
      i++;
    }
  }
  h += '</div><p class="small muted slot-hint">连续多格：先点开始的那一格，在预订页里选结束时间。</p></div>';
  return h;
}

function render() {
  const c = $('content');
  const rooms = data.rooms;
  if (!rooms.length) {
    c.innerHTML = '<div class="empty"><div class="icon" aria-hidden="true">🏢</div><h2>还没有会议室</h2><p class="muted">管理员添加会议室后，这里会显示每间会议室的空闲情况。</p><a class="btn" href="/admin-login.html">我是管理员，去添加</a></div>';
    return;
  }
  c.innerHTML = renderDesktop(rooms) + renderMobile(rooms);
}

function renderMyToday() {
  $('myToday').innerHTML = myTodayHtml({
    today: data.today, date: data.date, items: Array.isArray(data.myToday) ? data.myToday : [], expanded: mtExpanded,
  });
}

function showError() {
  $('myToday').innerHTML = '';
  $('content').innerHTML = '<div class="empty" role="alert"><div class="icon" aria-hidden="true">⚠️</div><h2>日程没有加载出来</h2><p class="muted">可能是网络或服务暂时有问题，请稍后重试。</p><button type="button" class="btn primary" id="retry">重试</button></div>';
  $('retry').addEventListener('click', () => load());
}

async function load() {
  const seq = ++loadSeq;
  const date = isDate(viewDate) ? viewDate : '';
  $('myToday').innerHTML = '';
  const res = await api('GET', '/api/schedule' + (date ? '?date=' + date : ''));
  if (seq !== loadSeq) return;
  if (!res.ok) {
    if (res.status === 400 && date) { location.replace('/'); return; }
    showError();
    return;
  }
  data = res.data;
  if (curRoom === null) {
    const q = Number(param('room'));
    curRoom = data.rooms.some((r) => r.id === q) ? q : (data.rooms[0]?.id ?? null);
  }
  mtExpanded = false;
  renderHeader();
  renderMyToday();
  render();
}

// —— 我今天的预订：点一条跳到它在表里的位置 ——
async function jumpTo(id) {
  if (data.date !== data.today) {
    // 正在看别的日期：切回今天的日程（与点“今天”相同），后退可回到原来的日期
    history.pushState(null, '', link(data.today));
    viewDate = data.today;
    await load();
    if (!data || data.date !== data.today) return;
  }
  const b = data.bookings.find((x) => x.id === id);
  if (!b) return; // 别处已取消、会议室已删除等：只显示今天，不定位
  let target;
  if (mobileMq.matches) {
    curRoom = b.roomId;
    history.replaceState(null, '', `/?date=${data.date}&room=${curRoom}`);
    render();
    const tab = $('content').querySelector(`.mobile-view [data-pick-room="${curRoom}"]`);
    if (tab) tab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
    target = $('content').querySelector(`.mobile-view .slot[data-booking-id="${id}"]`);
  } else {
    target = $('content').querySelector(`.desktop-view .bk-card[data-booking-id="${id}"]`);
  }
  if (!target) return;
  target.scrollIntoView({ block: 'center', inline: 'center', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  target.focus({ preventScroll: true });
  target.classList.remove('jump-hl');
  void target.offsetWidth; // 重新播放闪框
  target.classList.add('jump-hl');
  clearTimeout(hlTimer);
  hlTimer = setTimeout(() => target.classList.remove('jump-hl'), 2100);
}

$('myToday').addEventListener('click', (e) => {
  const toggle = e.target.closest('[data-mt-toggle]');
  if (toggle) {
    mtExpanded = !mtExpanded;
    renderMyToday();
    const again = $('myToday').querySelector('[data-mt-toggle]');
    if (again) again.focus();
    return;
  }
  const item = e.target.closest('[data-jump-id]');
  if (item) jumpTo(Number(item.dataset.jumpId));
});
window.addEventListener('popstate', () => location.reload());

// —— 详情与取消 ——
function findBooking(id) { return data.bookings.find((b) => b.id === id); }

function detailHtml(b, extraNotice = '') {
  const room = data.rooms.find((r) => r.id === b.roomId);
  let h = `<h2>${esc(b.topic)}</h2><dl><dt>会议室</dt><dd>${esc(room ? room.name : b.roomName)}</dd><dt>时间</dt><dd>${esc(dateLabel(b.date))} ${b.start}–${b.end}</dd>`
    + `<dt>预订人</dt><dd>${esc(b.booker)}${b.mine ? ' <span class="detail-tag">本设备订的</span>' : ''}</dd></dl>`;
  h += extraNotice;
  if (b.cancellable) {
    h += '<div class="actions"><button type="button" class="btn" data-action="close">关闭</button><button type="button" class="btn danger" data-action="ask">取消这条预订</button></div>';
  } else if (b.started) {
    h += '<div class="notice warn small">这条预订已经开始，不能取消。</div><div class="actions"><button type="button" class="btn" data-action="close">关闭</button></div>';
  } else {
    h += `<div class="notice info small">这条预订不是在本设备上订的，不能在这里取消。需要用这个时段请直接联系 ${esc(b.booker)}。</div><div class="actions"><button type="button" class="btn" data-action="close">关闭</button></div>`;
  }
  return h;
}

function openBooking(id) {
  const b = findBooking(id);
  if (!b) return;
  openDialog(detailHtml(b), { close: closeDialog, ask: () => confirmCancel(b) });
}

function confirmCancel(b) {
  const room = data.rooms.find((r) => r.id === b.roomId);
  openDialog(`<h2>确定取消这条预订？</h2><p>${esc(room ? room.name : b.roomName)} · ${esc(dateLabel(b.date))} ${b.start}–${b.end}<br>「${esc(b.topic)}」</p>`
    + '<p class="small muted">取消后这个时段恢复为空着，别人可以预订。取消后不能撤回。</p><div id="cancelMsg"></div>'
    + '<div class="actions"><button type="button" class="btn" data-action="back">不取消</button><button type="button" class="btn danger" data-action="go">确定取消</button></div>',
  { back: () => openBooking(b.id), go: (btn) => doCancel(b, btn) });
}

async function doCancel(b, btn) {
  btn.disabled = true;
  btn.textContent = '正在取消…';
  const res = await api('POST', `/api/bookings/${b.id}/cancel`, {});
  if (res.ok) {
    closeDialog();
    toast('已取消，该时段恢复为空着');
    await load();
    return;
  }
  if (res.error && ['ALREADY_CANCELLED', 'BOOKING_STARTED', 'NOT_OWN_DEVICE', 'BOOKING_NOT_FOUND'].includes(res.error.code)) {
    openDialog(`<h2>没有取消</h2><div class="notice warn" role="alert">${esc(res.error.message)}</div><div class="actions"><button type="button" class="btn" data-action="close">知道了</button></div>`,
      { close: closeDialog });
    await load();
    return;
  }
  btn.disabled = false;
  btn.textContent = '确定取消';
  $('cancelMsg').innerHTML = '<div class="notice err small" role="alert">没有取消成功。网络或服务暂时有问题，请重试。</div>';
}

// —— 事件 ——
$('content').addEventListener('click', (e) => {
  const free = e.target.closest('[data-start][data-room-id]');
  if (free) { location.href = bookUrl(Number(free.dataset.roomId), toMin(free.dataset.start)); return; }
  const bk = e.target.closest('[data-booking-id]');
  if (bk) { openBooking(Number(bk.dataset.bookingId)); return; }
  const tab = e.target.closest('[data-pick-room]');
  if (tab) {
    curRoom = Number(tab.dataset.pickRoom);
    history.replaceState(null, '', `/?date=${data.date}&room=${curRoom}`);
    render();
    const sel = $('content').querySelector(`[data-pick-room="${curRoom}"]`);
    if (sel) { sel.focus(); sel.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
});
$('content').addEventListener('keydown', (e) => {
  const bk = e.target.closest('.slot[data-booking-id]');
  if (bk && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openBooking(Number(bk.dataset.bookingId)); }
});
$('datePick').addEventListener('change', (e) => { if (isDate(e.target.value)) location.href = link(e.target.value); });

load();
