// 手机布局检查：无整页横向滚动；可点控件不小于 40×40；文字不小于 12px（正文不小于 14px）；控件不被遮挡。
import { expect } from '@playwright/test';

export async function checkLayout(page, label) {
  const report = await page.evaluate(() => {
    const vw = window.innerWidth;
    const problems = [];
    const isShown = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') return false;
      if (el.closest('.sr-only')) return false;
      return true;
    };
    if (document.documentElement.scrollWidth > vw) problems.push(`整页横向滚动 scrollWidth=${document.documentElement.scrollWidth}`);
    // 有弹窗打开时，背后的页面被遮罩盖住是预期的：只检查弹窗里的控件
    const openDialog = document.querySelector('.mask.show [role="dialog"]');
    const root = openDialog || document;
    const controls = root.querySelectorAll('button, input, select, a.btn, [role="tab"], [role="button"], .footer a');
    for (const el of controls) {
      if (!isShown(el)) continue;
      const r = el.getBoundingClientRect();
      const name = (el.getAttribute('aria-label') || el.textContent || el.id || el.tagName).trim().slice(0, 30);
      if (r.height < 40 - 0.5 || r.width < 40 - 0.5) problems.push(`控件太小 ${name} ${Math.round(r.width)}×${Math.round(r.height)}`);
      // 不在横向滚动容器里的控件不能超出视口
      const scroller = el.closest('.room-tabs, .grid-scroll');
      if (!scroller && (r.left < -0.5 || r.right > vw + 0.5)) problems.push(`控件超出视口 ${name}`);
      // 在视口内的控件，点它的中心点要命中它自己
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      if (cx >= 0 && cx <= vw && cy >= 0 && cy <= window.innerHeight) {
        const hit = document.elementFromPoint(cx, cy);
        if (hit && !(el === hit || el.contains(hit) || hit.contains(el) || (el.labels && [...el.labels].includes(hit)))) {
          problems.push(`控件被遮挡 ${name}`);
        }
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const BODY_SEL = 'input, select, .slot .t, .dialog dd, .dialog h2, h1, h2, .notice:not(.small), .field label, .room-tab, .btn';
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      if (!el || !isShown(el)) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      const text = n.textContent.trim().slice(0, 20);
      if (size < 12) problems.push(`文字太小 ${size}px「${text}」`);
      else if (el.closest(BODY_SEL) && !el.closest('.cap, .counter, .mine-tag, .detail-tag, .today-tag, .now-tag') && size < 14) problems.push(`正文太小 ${size}px「${text}」`);
      // 文字不被截断：没有横向溢出
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'hidden' && !el.closest('.room-tabs')) problems.push(`文字被截断「${text}」`);
    }
    return problems;
  });
  expect(report, `${label}：${report.join('；')}`).toEqual([]);
}
