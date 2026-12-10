// 管理员口令页。
import { $, api, esc } from './common.js';

let unlockTimer = null;

function showMsg(text, cls = 'err') {
  $('msg').innerHTML = `<div class="notice ${cls}" role="alert">${esc(text)}</div>`;
}

function setDisabled(disabled) {
  $('pw').disabled = disabled;
  $('go').disabled = disabled;
}

function lock(seconds, message) {
  setDisabled(true);
  $('f-pw').classList.remove('invalid');
  $('pw').value = '';
  showMsg(message || '连续输错 5 次，请 5 分钟后再试。');
  clearTimeout(unlockTimer);
  unlockTimer = setTimeout(async () => {
    const st = await api('GET', '/api/admin/session');
    if (st.ok && st.data.locked) { lock(st.data.retryAfterSeconds); return; }
    setDisabled(false);
    $('msg').innerHTML = '';
    $('pw').focus();
  }, Math.max(1, seconds) * 1000 + 500);
}

async function init() {
  const st = await api('GET', '/api/admin/session');
  if (!st.ok) { showMsg('网络或服务暂时有问题，请稍后刷新重试。'); return; }
  if (st.data.admin) { location.replace('/admin.html'); return; }
  if (!st.data.configured) {
    setDisabled(true);
    showMsg('管理员口令还没有设定，请联系网站运维。', 'warn');
    return;
  }
  if (st.data.locked) { lock(st.data.retryAfterSeconds); return; }
  $('pw').focus();
}

$('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = $('pw').value;
  if (!pw) {
    $('f-pw').classList.add('invalid');
    showMsg('请输入管理员口令。');
    $('pw').focus();
    return;
  }
  $('go').disabled = true;
  $('go').textContent = '正在验证…';
  const res = await api('POST', '/api/admin/session', { password: pw });
  $('go').disabled = false;
  $('go').textContent = '进入管理';
  if (res.ok) { location.replace('/admin.html'); return; }
  const code = res.error?.code;
  if (code === 'WRONG_PASSWORD') {
    $('f-pw').classList.add('invalid');
    $('pw').setAttribute('aria-invalid', 'true');
    const left = res.error.remainingAttempts;
    showMsg('口令不对，请重新输入。' + (left > 0 && left <= 2 ? `再输错 ${left} 次将暂停 5 分钟。` : ''));
    $('pw').select();
    $('pw').focus();
  } else if (code === 'LOCKED') {
    lock(res.error.retryAfterSeconds);
  } else if (code === 'ADMIN_NOT_CONFIGURED') {
    setDisabled(true);
    showMsg('管理员口令还没有设定，请联系网站运维。', 'warn');
  } else {
    showMsg('网络或服务暂时有问题，没有验证成功，请重试。');
  }
});

init();
