// 预订页：带入会议室/日期/开始时间；撞车时列出全部冲突。
import {
  $, api, esc, fmt, toMin, dateLabel, addDays, isDate, param, charLen,
  STEP, DAY_START, DAY_END,
} from './common.js';

const TOPIC_MAX = 50;
const BOOKER_MAX = 20;
let ctx = null; // { rooms, now, serverTime, lastBookerName }

function formHtml() {
  let starts = '';
  for (let t = DAY_START; t < DAY_END; t += STEP) starts += `<option value="${fmt(t)}">${fmt(t)}</option>`;
  const rooms = ctx.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}（能坐 ${r.capacity} 人）</option>`).join('');
  return `<form class="card" id="f" novalidate>
    <div class="field" id="f-room"><label for="room">会议室</label><select id="room" name="room">${rooms}</select></div>
    <div class="field" id="f-date"><label for="date">日期</label><input type="date" id="date" name="date" min="${ctx.now.date}" max="9999-12-31" aria-describedby="err-date"><div class="err-msg" id="err-date"></div></div>
    <div class="row2">
      <div class="field" id="f-s"><label for="s">开始时间</label><select id="s" name="start">${starts}</select></div>
      <div class="field" id="f-e"><label for="e">结束时间</label><select id="e" name="end" aria-describedby="err-time"></select></div>
    </div>
    <div class="err-msg time-err" id="err-time"></div>
    <div class="hint small muted dur" id="dur" aria-live="polite"></div>
    <div class="field" id="f-topic">
      <div class="label-row"><label for="topic">会议主题</label><span class="counter" id="c-topic" aria-hidden="true">0/${TOPIC_MAX}</span></div>
      <input id="topic" name="topic" placeholder="例如：产品周会" autocomplete="off" aria-describedby="err-topic">
      <div class="err-msg" id="err-topic"></div>
    </div>
    <div class="field" id="f-who">
      <div class="label-row"><label for="who">预订人</label><span class="counter" id="c-who" aria-hidden="true">0/${BOOKER_MAX}</span></div>
      <input id="who" name="booker" placeholder="填你的名字" autocomplete="name" aria-describedby="whoHint err-who">
      <div class="hint" id="whoHint"></div>
      <div class="err-msg" id="err-who"></div>
    </div>
    <div class="form-actions">
      <button type="submit" class="btn primary" id="submitBtn">确认预订</button>
      <a class="btn" href="/" id="cancelLink">取消</a>
    </div>
    <p class="small muted note-bottom">预订成功后，只能在本设备、本浏览器上取消这条预订。</p>
  </form>`;
}

function fillEnds(keep) {
  const s = toMin($('s').value);
  let h = '';
  for (let t = s + STEP; t <= DAY_END; t += STEP) h += `<option value="${fmt(t)}">${fmt(t)}</option>`;
  $('e').innerHTML = h;
  $('e').value = keep && toMin(keep) > s ? keep : fmt(s + STEP);
}

function updateDur() {
  const d = toMin($('e').value) - toMin($('s').value);
  const hours = d / 60;
  $('dur').textContent = d > 0 ? `共 ${Number.isInteger(hours) ? hours : hours.toFixed(1)} 小时（${d / STEP} 格）。一次可以连续订多格。` : '';
}

function updateCounters() {
  for (const [id, cid, max] of [['topic', 'c-topic', TOPIC_MAX], ['who', 'c-who', BOOKER_MAX]]) {
    const n = charLen($(id).value.trim());
    $(cid).textContent = `${n}/${max}`;
    $(cid).classList.toggle('over', n > max);
  }
}

function updateBackLinks() {
  const href = `/?date=${$('date').value || ctx.now.date}&room=${$('room').value}`;
  $('cancelLink').href = href;
  $('backTop').href = href;
}

function firstOpenStart(date) {
  if (date > ctx.now.date) return DAY_START;
  for (let t = DAY_START; t < DAY_END; t += STEP) if (t + STEP > ctx.now.minute) return t;
  return null;
}

function setDefaults() {
  const roomQ = Number(param('room'));
  if (ctx.rooms.some((r) => r.id === roomQ)) $('room').value = String(roomQ);
  let date = param('date');
  if (!isDate(date)) date = ctx.now.date;
  let start = param('start') ?? param('s');
  const sm = start ? toMin(start) : NaN;
  if (!(sm >= DAY_START && sm < DAY_END && sm % STEP === 0)) {
    let first = firstOpenStart(date);
    if (first === null) { date = addDays(ctx.now.date, 1); first = DAY_START; }
    start = fmt(first);
  }
  $('date').value = date;
  $('s').value = start;
  fillEnds();
  if (ctx.lastBookerName) {
    $('who').value = ctx.lastBookerName;
    $('whoHint').textContent = '已填入本设备上次用的名字，可以改。';
  }
}

function clearErrors() {
  $('msg').innerHTML = '';
  for (const id of ['f-topic', 'f-who', 'f-s', 'f-e', 'f-date', 'f-room']) $(id).classList.remove('invalid');
  for (const id of ['err-topic', 'err-who', 'err-time', 'err-date']) $(id).textContent = '';
  for (const id of ['topic', 'who', 'e', 's', 'date']) $(id).removeAttribute('aria-invalid');
}

function markInvalid(fieldId, inputId, errId, text) {
  $(fieldId).classList.add('invalid');
  $(inputId).setAttribute('aria-invalid', 'true');
  if (errId && text) $(errId).textContent = text;
}

function showMsg(html, cls = 'err') {
  $('msg').innerHTML = `<div class="notice ${cls}" role="alert">${html}</div>`;
  $('msg').scrollIntoView({ block: 'nearest' });
}

function applyFieldErrors(fields) {
  const missing = [];
  if (fields.topic === 'REQUIRED') { missing.push('会议主题'); markInvalid('f-topic', 'topic', 'err-topic', '请填写会议主题'); }
  if (fields.booker === 'REQUIRED') { missing.push('预订人'); markInvalid('f-who', 'who', 'err-who', '请填写预订人名字'); }
  if (fields.topic === 'TOO_LONG') markInvalid('f-topic', 'topic', 'err-topic', `会议主题最多 ${TOPIC_MAX} 个字`);
  if (fields.booker === 'TOO_LONG') markInvalid('f-who', 'who', 'err-who', `预订人名字最多 ${BOOKER_MAX} 个字`);
  if (fields.end === 'END_NOT_AFTER_START') { markInvalid('f-s', 's'); markInvalid('f-e', 'e', 'err-time', '结束时间必须晚于开始时间'); }
  if (fields.start === 'INVALID_TIME' || fields.end === 'INVALID_TIME') markInvalid('f-e', 'e', 'err-time', '开始和结束时间只能选 08:00–20:00 之间的整点或半点');
  if (fields.date === 'INVALID_DATE') markInvalid('f-date', 'date', 'err-date', '请选择日期');
  return missing;
}

function successHtml(b) {
  const back = `/?date=${b.date}&room=${b.roomId}`;
  return `<div class="card success-card"><div class="icon" aria-hidden="true">✅</div><h1>预订成功</h1>
    <p>${esc(b.roomName)}<br>${esc(dateLabel(b.date))} ${b.start}–${b.end}<br>「${esc(b.topic)}」 · ${esc(b.booker)}</p>
    <p class="small muted">这条预订记在本设备上：只能在本设备、本浏览器上取消；换设备或清除浏览器数据后不能再取消。</p>
    <div class="form-actions"><a class="btn primary" href="${back}">回到日程</a><a class="btn" href="/book.html?date=${b.date}">再订一间</a></div></div>`;
}

function conflictHtml(list, roomId, date) {
  const fresh = list.find((c) => c.createdAt > ctx.serverTime);
  const title = fresh ? `刚刚被 ${esc(fresh.booker)} 订下了这个时段，没有预订成功。` : '和已有的预订撞了，没有预订成功。';
  const items = list.map((c) => `<li><b>${esc(c.booker)}</b> 订的「${esc(c.topic)}」，${esc(c.roomName)} ${esc(dateLabel(c.date))} ${c.start}–${c.end}</li>`).join('');
  return `<b class="title">${title}</b><ul class="conflicts">${items}</ul>`
    + `<div class="mt8"><a class="btn sm" href="/?date=${date}&room=${roomId}">看这间会议室的空闲时段</a></div>`;
}

async function submit() {
  clearErrors();
  const body = {
    roomId: Number($('room').value),
    date: $('date').value,
    start: $('s').value,
    end: $('e').value,
    topic: $('topic').value,
    booker: $('who').value,
  };
  // 页面先查一遍缺项与字数，服务端同样校验
  const pre = {};
  if (!body.topic.trim()) pre.topic = 'REQUIRED'; else if (charLen(body.topic.trim()) > TOPIC_MAX) pre.topic = 'TOO_LONG';
  if (!body.booker.trim()) pre.booker = 'REQUIRED'; else if (charLen(body.booker.trim()) > BOOKER_MAX) pre.booker = 'TOO_LONG';
  if (!isDate(body.date)) pre.date = 'INVALID_DATE';
  if (Object.keys(pre).length) {
    const missing = applyFieldErrors(pre);
    showMsg(missing.length ? `还缺少：${missing.join('、')}。填好后再提交。` : '请按提示修改后再提交。');
    (document.querySelector('.field.invalid input, .field.invalid select') || $('topic')).focus();
    return;
  }
  const btn = $('submitBtn');
  btn.disabled = true;
  btn.textContent = '正在预订…';
  const res = await api('POST', '/api/bookings', body);
  btn.disabled = false;
  btn.textContent = '确认预订';
  if (res.ok) {
    $('msg').innerHTML = '';
    $('main').innerHTML = successHtml(res.data.booking);
    document.title = '会议室预订 · 预订成功';
    $('main').querySelector('h1').setAttribute('tabindex', '-1');
    $('main').querySelector('h1').focus();
    return;
  }
  const err = res.error;
  if (!err || res.status >= 500 || res.network) {
    showMsg('没有预订成功，请重试。网络或服务暂时有问题，你填的内容还在。');
    return;
  }
  switch (err.code) {
    case 'VALIDATION_FAILED': {
      const missing = applyFieldErrors(err.fields || {});
      showMsg(esc(missing.length ? `还缺少：${missing.join('、')}。填好后再提交。` : err.message));
      break;
    }
    case 'SLOT_PAST':
      markInvalid('f-s', 's');
      markInvalid('f-date', 'date');
      showMsg(`${esc(dateLabel(body.date))} ${body.start} 这个时段已经过去，不能预订。请选现在之后的时段。`);
      break;
    case 'BOOKING_CONFLICT':
      markInvalid('f-s', 's');
      markInvalid('f-e', 'e');
      showMsg(conflictHtml(err.conflicts || [], body.roomId, body.date));
      break;
    case 'ROOM_NOT_FOUND':
      markInvalid('f-room', 'room');
      showMsg(esc(err.message) + '。请换一间会议室。');
      await reloadRooms();
      break;
    default:
      showMsg(esc(err.message || '没有预订成功，请重试。'));
  }
}

async function reloadRooms() {
  const res = await api('GET', '/api/rooms');
  if (!res.ok) return;
  ctx.rooms = res.data.rooms;
  const keep = $('room').value;
  $('room').innerHTML = ctx.rooms.map((r) => `<option value="${r.id}">${esc(r.name)}（能坐 ${r.capacity} 人）</option>`).join('');
  if (ctx.rooms.some((r) => String(r.id) === keep)) $('room').value = keep;
}

async function init() {
  const res = await api('GET', '/api/rooms');
  if (!res.ok) {
    $('formBox').innerHTML = '<div class="empty" role="alert"><div class="icon" aria-hidden="true">⚠️</div><h2>没有加载出来</h2><p class="muted">可能是网络或服务暂时有问题，请稍后重试。</p><button type="button" class="btn primary" id="retry">重试</button></div>';
    $('retry').addEventListener('click', () => { $('formBox').innerHTML = '<div class="loading"><span class="spinner"></span>正在加载…</div>'; init(); });
    return;
  }
  ctx = res.data;
  if (!ctx.rooms.length) {
    $('formBox').innerHTML = '<div class="empty"><div class="icon" aria-hidden="true">🏢</div><h2>还没有会议室</h2><p class="muted">管理员添加会议室后才能预订。</p><a class="btn" href="/">返回日程</a></div>';
    return;
  }
  $('formBox').innerHTML = formHtml();
  setDefaults();
  updateDur();
  updateCounters();
  updateBackLinks();
  $('s').addEventListener('change', () => { fillEnds($('e').value); updateDur(); });
  $('e').addEventListener('change', updateDur);
  $('date').addEventListener('change', updateBackLinks);
  $('room').addEventListener('change', updateBackLinks);
  for (const id of ['topic', 'who']) $(id).addEventListener('input', updateCounters);
  $('who').addEventListener('input', () => {
    $('whoHint').textContent = ctx.lastBookerName && $('who').value === ctx.lastBookerName ? '已填入本设备上次用的名字，可以改。' : '';
  });
  $('f').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
}

init();
