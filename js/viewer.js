// 看圖畫面：占卜照片、牌圖、使用說明的截圖共用。
// 兩指放大、點兩下放大或還原、放大後拖著看；沒放大時點圖片外面關閉，右上角的 ✕ 隨時可以關。
// 網站其他地方不讓畫面縮放（main.js），所以縮放在這裡自己算，不靠瀏覽器。
import { h } from './util.js';

export const MAX_ZOOM = 5;
const DOUBLE_ZOOM = 2.5;

/** 以 (px, py) 為中心從 v 縮放到 s；座標都是相對圖片原本的中心，所以手指下的那一點不會跑掉 */
export function zoomAt(v, s, px, py) {
  const k = s / v.s;
  return { s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
}

/** 放手後的位置：倍率在 1 到 MAX_ZOOM，圖片不會拖到離開畫面。box：圖片原本的寬高、中心和畫面大小 */
export function settle(v, { w, h: hgt, cx, cy, W, H }) {
  const s = Math.min(MAX_ZOOM, Math.max(1, v.s));
  const fit = (pos, size, c, full) => {
    const half = (size * s) / 2;
    return Math.min(Math.max(0, half - c), Math.max(Math.min(0, full - c - half), pos));
  };
  if (s === 1) return { s: 1, x: 0, y: 0 };
  return { s, x: fit(v.x, w, cx, W), y: fit(v.y, hgt, cy, H) };
}

/** 打開看圖畫面。reversed：逆位的牌倒著顯示；link：{ href, text } 下方的按鈕 */
export function lightbox(src, { alt = '照片', reversed = false, link = null } = {}) {
  const img = h('img', { alt, draggable: 'false' });
  const pic = h('div', { class: 'lb-pic' + (reversed ? ' rev' : '') }, img);
  const stage = h('div', { class: 'lb-stage' + (link ? ' has-link' : '') }, pic);
  const closeBtn = h('button', { class: 'lb-close', 'aria-label': '關閉', onclick: () => close() }, '✕');
  const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': alt }, stage, closeBtn,
    link ? h('a', { class: 'lb-link', href: link.href }, link.text) : null);

  let v = { s: 1, x: 0, y: 0 };
  const show = (next, smooth = false) => {
    v = next;
    pic.style.transition = smooth ? 'transform .2s ease-out' : 'none';
    pic.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.s})`;
    box.classList.toggle('zoomed', v.s > 1.01);
  };
  // 剛打開時整張圖剛好放得進畫面；小圖最多先放到兩倍
  const fitImage = () => {
    if (!img.naturalWidth) return;
    const p = getComputedStyle(stage);
    const W = stage.clientWidth - parseFloat(p.paddingLeft) - parseFloat(p.paddingRight);
    const H = stage.clientHeight - parseFloat(p.paddingTop) - parseFloat(p.paddingBottom);
    const k = Math.min(W / img.naturalWidth, H / img.naturalHeight, 2);
    img.style.width = `${img.naturalWidth * k}px`;
    img.style.height = `${img.naturalHeight * k}px`;
  };
  img.addEventListener('load', fitImage);
  const layout = () => ({ w: pic.offsetWidth, h: pic.offsetHeight, cx: pic.offsetLeft + pic.offsetWidth / 2, cy: pic.offsetTop + pic.offsetHeight / 2, W: stage.clientWidth, H: stage.clientHeight });
  const rel = (x, y) => { const r = stage.getBoundingClientRect(), l = layout(); return [x - r.left - l.cx, y - r.top - l.cy]; };

  const pts = new Map(); // 目前按著的手指
  let last = null;       // 上一刻兩指（或一指）的中心和距離
  let moved = false, downAt = null, tap = null;
  const now = () => {
    const p = [...pts.values()].slice(0, 2);
    const [a, b = a] = p;
    return { n: p.length, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { stage.setPointerCapture(e.pointerId); } catch { /* 手指已經離開 */ }
    if (!pts.size) { moved = false; downAt = { x: e.clientX, y: e.clientY }; }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size > 1) moved = true;
    last = now();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!moved && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 8) return;
    moved = true;
    const p = now();
    let next = v;
    if (p.n === 2 && last.d > 0) {
      next = zoomAt(v, Math.min(MAX_ZOOM * 1.2, Math.max(0.7, v.s * (p.d / last.d))), ...rel(last.x, last.y));
    }
    if (p.n === 2 || v.s > 1) next = { ...next, x: next.x + p.x - last.x, y: next.y + p.y - last.y };
    last = p;
    show(p.n === 1 ? settle(next, layout()) : next);
  });
  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size) { last = now(); return; } // 還有一指按著：接著用那一指拖
    show(settle(v, layout()), true);
    if (moved || e.type === 'pointercancel') { tap = null; return; }
    const { clientX: x, clientY: y } = e;
    if (tap && e.timeStamp - tap.t < 320 && Math.hypot(x - tap.x, y - tap.y) < 30) {
      tap = null;
      show(v.s > 1.01 ? { s: 1, x: 0, y: 0 } : settle(zoomAt(v, DOUBLE_ZOOM, ...rel(x, y)), layout()), true);
      return;
    }
    tap = { t: e.timeStamp, x, y };
    const r = pic.getBoundingClientRect();
    const outside = x < r.left || x > r.right || y < r.top || y > r.bottom;
    if (v.s <= 1.01 && outside) close();
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  // 不讓這次觸控再變成點擊，免得關掉後點到後面的頁面
  stage.addEventListener('touchend', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // 電腦：滾輪縮放
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = Math.min(MAX_ZOOM, Math.max(1, v.s * Math.exp(-e.deltaY * 0.002)));
    show(settle(zoomAt(v, s, ...rel(e.clientX, e.clientY)), layout()));
  }, { passive: false });

  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const onResize = () => { fitImage(); show({ s: 1, x: 0, y: 0 }); }; // 手機轉向
  const before = document.activeElement;
  const hadLock = document.body.classList.contains('no-scroll');
  let closed = false;
  function close(now = false) {
    if (closed) return;
    closed = true;
    window.removeEventListener('hashchange', leave);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('keydown', onKey);
    if (!hadLock) document.body.classList.remove('no-scroll');
    if (now) { box.remove(); return; }
    box.classList.add('closing'); // 淡出時還蓋在上面，連點兩下也不會點到後面
    setTimeout(() => box.remove(), 200);
    before?.focus?.({ preventScroll: true });
  }
  const leave = () => close(true);
  window.addEventListener('hashchange', leave);
  window.addEventListener('resize', onResize);
  document.addEventListener('keydown', onKey);
  document.body.append(box);
  img.src = src;
  document.body.classList.add('no-scroll');
  closeBtn.focus({ preventScroll: true });
  return close;
}
