// 会议室管理页：列表、新增/修改弹窗、删除、退出管理。
import { $, api, esc, charLen, toast, openDialog, closeDialog } from './common.js';

const NAME_MAX = 20;
let rooms = [];

const toLogin = () => location.replace('/admin-login.html');

function render() {
  const c = $('content');
  if (!rooms.length) {
    c.innerHTML = '<div class="empty"><div class="icon" aria-hidden="true">🏢</div><h2>还没有会议室</h2><p class="muted">新增会议室后，大家就能在首页看到并预订。</p><button type="button" class="btn primary" data-act="add">＋ 新增第一间会议室</button></div>';
    return;
  }
  let h = '<div class="list-box"><table class="list"><thead><tr><th scope="col">名称</th><th scope="col">能坐几个人</th><th scope="col">未来预订</th><th scope="col"><span class="sr-only">操作</span></th></tr></thead><tbody>';
  for (const r of rooms) {
    const n = r.futureBookings;
    h += `<tr data-room-row="${r.id}"><td><b>${esc(r.name)}</b></td><td>能坐 ${r.capacity} 人</td><td class="muted">${n ? n + ' 条未来预订' : '没有未来预订'}</td>`
      + `<td class="ops"><button type="button" class="btn sm" data-act="edit" data-id="${r.id}" aria-label="修改 ${esc(r.name)}">修改</button> `
      + `<button type="button" class="btn sm text-danger" data-act="delete" data-id="${r.id}" aria-label="删除 ${esc(r.name)}">删除</button></td></tr>`;
  }
  c.innerHTML = h + '</tbody></table></div>';
}

async function load() {
  const res = await api('GET', '/api/admin/rooms');
  if (res.status === 401) { toLogin(); return false; }
  if (!res.ok) {
    $('content').innerHTML = '<div class="empty" role="alert"><div class="icon" aria-hidden="true">⚠️</div><h2>会议室列表没有加载出来</h2><p class="muted">可能是网络或服务暂时有问题，请稍后重试。</p><button type="button" class="btn primary" data-act="retry">重试</button></div>';
    return false;
  }
  rooms = res.data.rooms;
  render();
  return true;
}

function formHtml(room, v, errs = {}) {
  const title = room ? '修改会议室' : '新增会议室';
  return `<h2>${title}</h2>${errs.top ? `<div class="notice err small" role="alert">${esc(errs.top)}</div>` : ''}
    <form id="roomForm" novalidate>
    <div class="field${errs.name ? ' invalid' : ''}">
      <div class="label-row"><label for="nm">名称</label><span class="counter" id="nm-hint">最多 ${NAME_MAX} 字</span></div>
      <input id="nm" name="name" value="${esc(v.name)}" placeholder="例如：小会议室 C" autocomplete="off" aria-describedby="nm-hint${errs.name ? ' nm-err' : ''}"${errs.name ? ' aria-invalid="true"' : ''}>
      ${errs.name ? `<div class="err-msg" id="nm-err">${esc(errs.name)}</div>` : ''}
    </div>
    <div class="field${errs.cap ? ' invalid' : ''}">
      <label for="cp">能坐几个人</label>
      <input id="cp" name="capacity" inputmode="numeric" value="${esc(v.cap)}" placeholder="例如：8" autocomplete="off" aria-describedby="cp-hint${errs.cap ? ' cp-err' : ''}"${errs.cap ? ' aria-invalid="true"' : ''}>
      <div class="hint" id="cp-hint">填 1–999 的整数</div>
      ${errs.cap ? `<div class="err-msg" id="cp-err">${esc(errs.cap)}</div>` : ''}
    </div>
    <div class="actions"><button type="button" class="btn" data-action="close">取消</button><button type="submit" class="btn primary" id="saveBtn">保存</button></div>
    </form>`;
}

function openForm(room, v, errs) {
  const values = v || { name: room ? room.name : '', cap: room ? String(room.capacity) : '' };
  const focus = errs?.name ? '#nm' : errs?.cap ? '#cp' : '#nm';
  openDialog(formHtml(room, values, errs), {
    close: closeDialog,
    submit: () => save(room),
  }, { focus });
}

const CAP_MSG = '能坐几个人要填 1–999 的整数';

async function save(room) {
  const name = $('nm').value.trim();
  const cap = $('cp').value.trim();
  const errs = {};
  if (!name) errs.name = '请填写名称';
  else if (charLen(name) > NAME_MAX) errs.name = `名称最多 ${NAME_MAX} 个字`;
  if (!/^\d+$/.test(cap) || Number(cap) < 1 || Number(cap) > 999) errs.cap = CAP_MSG;
  if (errs.name || errs.cap) { openForm(room, { name: $('nm').value, cap: $('cp').value }, errs); return; }
  const btn = $('saveBtn');
  btn.disabled = true;
  btn.textContent = '正在保存…';
  const body = { name, capacity: Number(cap) };
  const res = room ? await api('PUT', `/api/admin/rooms/${room.id}`, body) : await api('POST', '/api/admin/rooms', body);
  if (res.ok) {
    closeDialog();
    toast(room ? '已保存，首页已按新信息显示' : `已新增「${name}」，首页已显示`);
    await load();
    return;
  }
  if (res.status === 401) { toLogin(); return; }
  const kept = { name: $('nm').value, cap: $('cp').value };
  const code = res.error?.code;
  if (code === 'ROOM_NAME_TAKEN') openForm(room, kept, { name: `已经有叫「${name}」的会议室了，换个名称` });
  else if (code === 'VALIDATION_FAILED') {
    const f = res.error.fields || {};
    openForm(room, kept, {
      name: f.name === 'REQUIRED' ? '请填写名称' : f.name === 'TOO_LONG' ? `名称最多 ${NAME_MAX} 个字` : undefined,
      cap: f.capacity ? CAP_MSG : undefined,
    });
  } else if (code === 'ROOM_NOT_FOUND') {
    closeDialog();
    toast('这间会议室已经被删除');
    await load();
  } else openForm(room, kept, { top: '网络出错，没有保存成功。你填的内容还在，请重试。' });
}

function blockedHtml(room, n) {
  return `<h2>不能删除「${esc(room.name)}」</h2><div class="notice warn">这间会议室还有 <b>${n} 条</b>未来预订，不能删除。等这些预订结束或被取消后再删除。</div>`
    + '<div class="actions"><button type="button" class="btn" data-action="close">知道了</button></div>';
}

function askDelete(room) {
  if (room.futureBookings > 0) { openDialog(blockedHtml(room, room.futureBookings), { close: closeDialog }); return; }
  openDialog(`<h2>删除「${esc(room.name)}」？</h2><p>删除后首页不再显示这间会议室，也不能再预订。它过去的预订记录仍会保留。</p><div id="delMsg"></div>`
    + '<div class="actions"><button type="button" class="btn" data-action="close">不删除</button><button type="button" class="btn danger" data-action="go">确定删除</button></div>',
  { close: closeDialog, go: (btn) => doDelete(room, btn) });
}

async function doDelete(room, btn) {
  btn.disabled = true;
  btn.textContent = '正在删除…';
  const res = await api('DELETE', `/api/admin/rooms/${room.id}`, {});
  if (res.ok) { closeDialog(); toast(`已删除「${room.name}」`); await load(); return; }
  if (res.status === 401) { toLogin(); return; }
  const code = res.error?.code;
  if (code === 'ROOM_HAS_FUTURE_BOOKINGS') {
    openDialog(blockedHtml(room, res.error.futureBookings), { close: closeDialog });
    await load();
  } else if (code === 'ROOM_NOT_FOUND') {
    closeDialog();
    toast('这间会议室已经被删除');
    await load();
  } else {
    btn.disabled = false;
    btn.textContent = '确定删除';
    $('delMsg').innerHTML = '<div class="notice err small" role="alert">网络出错，没有删除成功，请重试。</div>';
  }
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const room = rooms.find((r) => r.id === Number(el.dataset.id));
  if (el.dataset.act === 'add') openForm(null);
  else if (el.dataset.act === 'edit' && room) openForm(room);
  else if (el.dataset.act === 'delete' && room) askDelete(room);
  else if (el.dataset.act === 'retry') load();
});
$('addBtn').addEventListener('click', () => openForm(null));
$('logout').addEventListener('click', async () => {
  $('logout').disabled = true;
  const res = await api('DELETE', '/api/admin/session', {});
  if (!res.ok && !res.network) { $('logout').disabled = false; toast('没有退出成功，请重试'); return; }
  if (res.network) { $('logout').disabled = false; toast('网络出错，没有退出成功，请重试'); return; }
  location.href = '/';
});

load();
