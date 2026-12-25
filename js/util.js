// 共用小工具：建立元素、日期格式、提示訊息、底部面板

/** 建立元素。attrs 裡 on* 是事件、class/style/html 特別處理，其他當屬性。 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, children);
  return el;
}

/** 跟 el.append 一樣，但會略過 null／false */
export function add(el, ...children) { append(el, children); return el; }

/** 跟 el.replaceChildren 一樣，但會略過 null／false */
export function fill(el, ...children) { el.replaceChildren(); append(el, children); return el; }

function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID().toUpperCase();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map((v) => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`.toUpperCase();
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fmtDate = (d) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
export const fmtDateTime = (d) => `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fmtMonth = (d) => `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
export const weekdayName = (i) => WEEK[i];

/** 匯出用：ISO 8601，只到秒（跟原生版一致） */
export function isoSeconds(d) {
  return new Date(Math.floor(d.getTime() / 1000) * 1000).toISOString().replace('.000Z', 'Z');
}

/** <input type="datetime-local"> 用的字串 */
export function toLocalInput(d) {
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let toastTimer;
export function toast(msg, ms = 2200) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/** 底部面板。回傳 close()；content 可以是元素或 (close) => 元素。
 *  上方橫槓（或內容捲到最上面時往下拉）可以拖著關閉：拉得夠遠或夠快就關，不夠就彈回。 */
export function openSheet(content, { full = false, onClose } = {}) {
  const root = document.getElementById('sheet-root');
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    onClose?.();
  };
  const grab = h('div', { class: 'grab-zone', role: 'separator', title: '往下拉關閉', 'aria-label': '往下拉關閉' }, h('div', { class: 'grab' }));
  const sheet = h('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true' }, grab);
  sheet.appendChild(typeof content === 'function' ? content(close) : content);
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === backdrop && !dragMoved) close(); } }, sheet);
  root.appendChild(backdrop);
  let dragMoved = false;
  sheetDrag(sheet, grab, backdrop, close, (v) => { dragMoved = v; });
  return close;
}

const FORM_RE = /^(INPUT|TEXTAREA|SELECT)$/;
/** 底部面板的下拉關閉手勢 */
function sheetDrag(sheet, grab, backdrop, close, setMoved) {
  let armed = false, dragging = false, fromGrab = false, startX = 0, startY = 0, dy = 0, lastY = 0, lastT = 0, vel = 0, scroller = null;
  const scrolledUp = (el) => { // 從手指位置往上，有沒有任何可捲的區塊不在最上面
    for (let n = el; n && n !== backdrop; n = n.parentElement) if (n.scrollTop > 0) return true;
    return false;
  };
  const begin = (x, y, target) => {
    fromGrab = !!target.closest?.('.grab-zone');
    armed = fromGrab || (!FORM_RE.test(target.tagName) && !target.isContentEditable && !scrolledUp(target));
    dragging = false; startX = x; startY = lastY = y; dy = 0; vel = 0; lastT = performance.now(); scroller = target;
  };
  const move = (x, y, e) => {
    if (!armed) return;
    const d = y - startY;
    if (!dragging) {
      if (Math.abs(x - startX) > Math.abs(d) && Math.abs(x - startX) > 6) { armed = false; return; } // 橫向滑動不算
      if (d < 0 && !fromGrab) { armed = false; return; } // 往上推是捲內容
      if (d < 6) return;
      if (!fromGrab && scrolledUp(scroller)) { armed = false; return; }
      dragging = true; setMoved(true);
      sheet.style.transition = 'none'; sheet.style.animation = 'none';
    }
    if (e.cancelable) e.preventDefault(); // 拖的時候不捲內容，也不觸發瀏覽器的下拉重新整理
    dy = Math.max(0, d);
    const now = performance.now();
    vel = 0.7 * vel + 0.3 * ((y - lastY) / Math.max(1, now - lastT));
    lastY = y; lastT = now;
    sheet.style.transform = `translateY(${dy}px)`;
    backdrop.style.backgroundColor = `rgba(40,34,36,${(0.35 * Math.max(0, 1 - dy / sheet.offsetHeight)).toFixed(3)})`;
  };
  const end = () => {
    if (!dragging) { armed = false; return; }
    armed = dragging = false;
    setTimeout(() => setMoved(false), 0);
    const far = dy > Math.min(160, sheet.offsetHeight * 0.3);
    const fast = vel > 0.5 && dy > 24;
    if (far || fast) {
      sheet.style.transition = 'transform .2s ease-in';
      sheet.style.transform = 'translateY(100%)';
      backdrop.style.transition = 'background-color .2s'; backdrop.style.backgroundColor = 'rgba(40,34,36,0)';
      setTimeout(close, 200);
    } else {
      sheet.style.transition = 'transform .2s ease-out';
      sheet.style.transform = '';
      backdrop.style.backgroundColor = '';
    }
  };
  sheet.addEventListener('touchstart', (e) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.target); else armed = false; }, { passive: true });
  sheet.addEventListener('touchmove', (e) => { if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false });
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
  // 電腦上：滑鼠按住橫槓拖
  grab.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    e.preventDefault();
    begin(e.clientX, e.clientY, grab);
    const mv = (ev) => move(ev.clientX, ev.clientY, ev);
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); end(); };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  });
}

export function confirmSheet({ title, message, ok = '確定', cancel = '取消', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    openSheet((close) => h('div', { class: 'stack' },
      h('h3', { class: 'serif' }, title),
      message ? h('p', { class: 'muted center small', style: { margin: '0 0 8px' } }, message) : null,
      h('button', { class: 'btn block ' + (danger ? 'danger' : 'primary'), style: danger ? { background: 'var(--sunken)' } : null, onclick: () => { result = true; close(); } }, ok),
      h('button', { class: 'btn block', onclick: () => close() }, cancel),
    ), { onClose: () => resolve(result) });
  });
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', top: '-1000px' } });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function lightbox(src) {
  const box = h('div', { class: 'lightbox', onclick: () => box.remove() }, h('img', { src, alt: '照片' }));
  document.body.appendChild(box);
}

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
