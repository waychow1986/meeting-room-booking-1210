// 会议室预订 ·「我今天的预订」原型数据（全部写死，不连后端）
// 原型里把“现在”固定为 2026-12-10（周四）14:10。
var NOW = { date: '2026-12-10', min: 14 * 60 + 10 };
var DAY_START = 8 * 60, DAY_END = 20 * 60, STEP = 30;

var ROOMS = [
  { id: 1, name: '大会议室', cap: 20 },
  { id: 2, name: '小会议室 A', cap: 6 },
  { id: 3, name: '小会议室 B', cap: 6 },
  { id: 4, name: '洽谈室', cap: 4 },
  { id: 5, name: '培训室', cap: 30 },
  { id: 6, name: '电话间', cap: 2 }
];

// mine = 本设备订的；cancelled = 已取消（日程表里不显示）
var BOOKINGS = [
  { id: 101, room: 1, date: '2026-12-10', s: '09:00', e: '10:30', topic: '产品周会', who: '张伟' },
  { id: 102, room: 1, date: '2026-12-10', s: '14:00', e: '15:00', topic: '季度复盘', who: '王芳' },
  { id: 103, room: 1, date: '2026-12-10', s: '16:00', e: '17:30', topic: '明年 Q1 规划评审', who: '李娜', mine: true },
  { id: 104, room: 2, date: '2026-12-10', s: '10:00', e: '11:00', topic: '面试：前端工程师', who: '刘洋' },
  { id: 105, room: 2, date: '2026-12-10', s: '13:30', e: '14:30', topic: '设计评审', who: '李娜', mine: true },        // 进行中 → 列出
  { id: 106, room: 3, date: '2026-12-10', s: '08:30', e: '09:00', topic: '晨会', who: '赵磊' },
  { id: 112, room: 3, date: '2026-12-10', s: '10:00', e: '11:00', topic: '早上的需求对齐', who: '李娜', mine: true },  // 已结束 → 不列
  { id: 107, room: 3, date: '2026-12-10', s: '15:00', e: '16:00', topic: '和星辰科技沟通明年合同续签与报价调整的细节问题（第二轮）', who: '欧阳晓晓' },
  { id: 108, room: 4, date: '2026-12-10', s: '11:00', e: '12:00', topic: '供应商洽谈', who: '孙强' },
  { id: 109, room: 4, date: '2026-12-10', s: '18:00', e: '19:00', topic: '1:1 沟通', who: '李娜', mine: true },
  { id: 110, room: 5, date: '2026-12-10', s: '09:00', e: '12:00', topic: '新员工入职培训', who: '周敏' },
  { id: 113, room: 5, date: '2026-12-10', s: '15:30', e: '16:30', topic: '培训彩排', who: '李娜', mine: true, cancelled: true }, // 已取消 → 不列
  { id: 114, room: 5, date: '2026-12-10', s: '17:00', e: '18:00', topic: '部门分享会', who: '李娜' },               // 别的设备、同名 → 不列
  { id: 111, room: 6, date: '2026-12-10', s: '14:30', e: '15:00', topic: '远程面试', who: '吴昊' },
  { id: 201, room: 1, date: '2026-12-09', s: '10:00', e: '11:30', topic: '架构评审', who: '张伟' },
  { id: 202, room: 3, date: '2026-12-09', s: '14:00', e: '15:00', topic: '周报对齐', who: '赵磊', mine: true },
  { id: 203, room: 5, date: '2026-12-09', s: '13:00', e: '17:00', topic: '安全培训', who: '周敏' },
  { id: 301, room: 1, date: '2026-12-11', s: '09:30', e: '11:00', topic: '月度全员会', who: '王芳' },
  { id: 302, room: 2, date: '2026-12-11', s: '15:00', e: '16:30', topic: '需求评审', who: '李娜', mine: true },     // 明天 → 不列
  { id: 303, room: 4, date: '2026-12-11', s: '10:00', e: '10:30', topic: '面试：测试工程师', who: '刘洋' }
];

// “数据很多”演示：12 间会议室；本设备今天还有 7 条，其中两条在最右边、要横向滚动才看得到的会议室
function manyData() {
  var names = ['大会议室', '小会议室 A', '小会议室 B', '洽谈室', '培训室', '电话间', '3 楼会议室 301', '3 楼会议室 302', '3 楼会议室 303', '路演厅', '董事会议室', '电话间 2'];
  var caps = [20, 6, 6, 4, 30, 2, 8, 8, 10, 60, 12, 2];
  var who = ['张伟', '王芳', '刘洋', '陈静', '赵磊', '孙强', '周敏', '吴昊', '郑爽', '欧阳晓晓'];
  var topics = ['周会', '需求评审', '面试', '客户沟通', '复盘', '培训', '方案讨论', '1:1 沟通', '项目启动会', '预算评审'];
  var rooms = names.map(function (n, i) { return { id: 100 + i, name: n, cap: caps[i] }; });
  var mine = [
    { room: 100, s: '14:00', e: '15:00', topic: '和法务过合同条款' },
    { room: 102, s: '15:00', e: '15:30', topic: '面试：后端工程师' },
    { room: 104, s: '15:30', e: '17:00', topic: '新人带教' },
    { room: 106, s: '16:00', e: '16:30', topic: '供应商电话' },
    { room: 108, s: '17:00', e: '18:00', topic: '迭代评审' },
    { room: 110, s: '18:00', e: '19:00', topic: '董事会材料预演' },
    { room: 111, s: '19:00', e: '20:00', topic: '和海外团队的晚间电话会（跨时区，请准时上线）' }
  ];
  var bks = [], id = 900;
  mine.forEach(function (m) { bks.push({ id: id++, room: m.room, date: NOW.date, s: m.s, e: m.e, topic: m.topic, who: '李娜', mine: true }); });
  function busy(roomId, s, e) { return bks.some(function (b) { return b.room === roomId && toMin(b.s) < e && s < toMin(b.e); }); }
  rooms.forEach(function (r, i) {
    var t = DAY_START + (i % 3) * 30;
    while (t < DAY_END - 30) {
      var len = 30 * (1 + ((i + t / 30) % 3));
      if (t + len > DAY_END) len = DAY_END - t;
      if (!busy(r.id, t, t + len)) bks.push({ id: id++, room: r.id, date: NOW.date, s: fmt(t), e: fmt(t + len), topic: topics[(i + t / 30) % topics.length], who: who[(i * 3 + t / 30) % who.length] });
      t += len + 30 * ((i + t / 60) % 2 ? 1 : 2);
    }
  });
  return { rooms: rooms, bookings: bks };
}

function toMin(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
function fmt(m) { var h = Math.floor(m / 60), mm = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm; }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function q(name) { var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search); return m ? decodeURIComponent(m[1]) : null; }
var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
function dateLabel(d) { var p = d.split('-'); var dt = new Date(+p[0], +p[1] - 1, +p[2]); return (+p[1]) + '月' + (+p[2]) + '日 ' + WEEK[dt.getDay()]; }
function addDays(d, n) { var p = d.split('-'); var dt = new Date(+p[0], +p[1] - 1, +p[2] + n);
  return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2); }
function hasEnded(b) { return b.date < NOW.date || (b.date === NOW.date && toMin(b.e) <= NOW.min); }
function hasStarted(b) { return b.date < NOW.date || (b.date === NOW.date && toMin(b.s) <= NOW.min); }
function roomName(id, rooms) { for (var i = 0; i < rooms.length; i++) if (rooms[i].id == id) return rooms[i].name; return ''; }

// 原型说明条：页面导航 + 本页可演示的状态 + 本状态的说明
function protoBar(current, states, notes) {
  var pages = [['index.html', '首页（桌面）'], ['mobile.html', '手机预览'], ['ROUNDS.md', '修改说明']];
  var st = q('state') || (states.length ? states[0][0] : '');
  var h = '<div class="proto-bar"><div class="row"><b>原型</b>' + pages.map(function (p) {
    return '<a href="' + p[0] + '"' + (p[0] === current ? ' class="on"' : '') + '>' + p[1] + '</a>'; }).join('') +
    '<span class="note">· 数据写死；“现在”固定为 2026-12-10 周四 14:10；本设备就是“李娜”这台电脑 · <span class="tbd">待定</span> 表示意图里没有、等你决定的规则（鼠标悬停看说明）</span></div>';
  if (states.length) h += '<div class="row"><b>演示状态：</b>' + states.map(function (s) {
    return '<a href="' + current + '?state=' + s[0] + '"' + (s[0] === st ? ' class="on"' : '') + '>' + s[1] + '</a>'; }).join('') + '</div>';
  if (notes && notes[st]) h += '<div class="row"><b>说明：</b><span class="note">' + notes[st] + '</span></div>';
  document.write(h + '</div>');
}
function toast(msg) { var t = document.getElementById('toast'); t.textContent = msg; t.className = 'toast show'; clearTimeout(toast.tm); toast.tm = setTimeout(function () { t.className = 'toast'; }, 3000); }
