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

/** 底部面板。回傳 close()；content 可以是元素或 (close) => 元素 */
export function openSheet(content, { full = false, onClose } = {}) {
  const root = document.getElementById('sheet-root');
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    onClose?.();
  };
  const sheet = h('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'grab' }));
  sheet.appendChild(typeof content === 'function' ? content(close) : content);
  const backdrop = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } }, sheet);
  root.appendChild(backdrop);
  return close;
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
