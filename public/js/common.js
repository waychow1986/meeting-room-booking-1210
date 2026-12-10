// 公共函数：接口调用、转义、日期标签、Toast、弹窗。
export const STEP = 30;
export const DAY_START = 8 * 60;
export const DAY_END = 20 * 60;

export const $ = (id) => document.getElementById(id);

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function toMin(s) {
  const p = String(s).split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

export function fmt(m) {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export function dateLabel(d) {
  const [y, m, day] = d.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return `${m}月${day}日 ${WEEK[wd]}`;
}

export function addDays(d, n) {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10);
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
  && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

export const param = (name) => new URLSearchParams(location.search).get(name);

export const charLen = (s) => [...s].length;

/**
 * 调用接口。返回 { ok, status, data, error, network }。
 * 网络失败时 network 为 true，status 为 0。
 */
export async function api(method, url, body) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (method !== 'GET') {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body ?? {});
  }
  let res;
  try {
    res = await fetch(url, opts);
  } catch {
    return { ok: false, status: 0, network: true, data: null, error: null };
  }
  let data = null;
  if (res.status !== 204) {
    try { data = await res.json(); } catch { data = null; }
  }
  return { ok: res.ok, status: res.status, data, error: data?.error ?? null, network: false };
}

let toastTimer;
export function toast(msg) {
  let t = $('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = 'toast show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 3500);
}

// —— 弹窗 ——
let lastFocus = null;
let currentHandlers = {};
let onCloseCb = null;

function ensureMask() {
  let mask = $('mask');
  if (!mask) {
    mask = document.createElement('div');
    mask.id = 'mask';
    mask.className = 'mask';
    mask.innerHTML = '<div class="dialog" id="dialog" role="dialog" aria-modal="true" tabindex="-1"></div>';
    document.body.appendChild(mask);
  }
  if (!mask.dataset.bound) {
    mask.dataset.bound = '1';
    mask.addEventListener('click', (e) => {
      if (e.target === mask) { closeDialog(); return; }
      const el = e.target.closest('[data-action]');
      if (el && mask.contains(el)) {
        e.preventDefault();
        const fn = currentHandlers[el.dataset.action];
        if (fn) fn(el, e);
      }
    });
    mask.addEventListener('submit', (e) => {
      e.preventDefault();
      const fn = currentHandlers.submit;
      if (fn) fn(e.target, e);
    });
    document.addEventListener('keydown', (e) => {
      if (!mask.classList.contains('show')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
      if (e.key === 'Tab') trapFocus(e, $('dialog'));
    });
  }
  return mask;
}

function focusables(root) {
  return [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])')];
}

function trapFocus(e, root) {
  const f = focusables(root);
  if (!f.length) return;
  const first = f[0];
  const last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/**
 * 打开弹窗。html 中第一个 h2 作为弹窗标题；[data-action] 的点击交给 handlers。
 * opts.focus：打开后聚焦的选择器（默认第一个输入框，否则最后一个按钮）。
 */
export function openDialog(html, handlers = {}, opts = {}) {
  const mask = ensureMask();
  const dlg = $('dialog');
  if (!mask.classList.contains('show')) lastFocus = document.activeElement;
  currentHandlers = handlers;
  onCloseCb = opts.onClose || null;
  dlg.innerHTML = html;
  const h = dlg.querySelector('h2');
  if (h) { h.id = 'dialog-title'; dlg.setAttribute('aria-labelledby', 'dialog-title'); }
  mask.classList.add('show');
  document.body.classList.add('modal-open');
  const target = (opts.focus && dlg.querySelector(opts.focus)) || dlg.querySelector('input, select')
    || [...dlg.querySelectorAll('.actions button')].pop() || dlg;
  target.focus();
  return dlg;
}

export function closeDialog() {
  const mask = $('mask');
  if (!mask || !mask.classList.contains('show')) return;
  mask.classList.remove('show');
  document.body.classList.remove('modal-open');
  $('dialog').innerHTML = '';
  currentHandlers = {};
  const cb = onCloseCb;
  onCloseCb = null;
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  if (cb) cb();
}

export const NETWORK_MSG = '网络或服务暂时有问题，请稍后重试。';
