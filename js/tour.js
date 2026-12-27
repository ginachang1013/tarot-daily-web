// 第一次開啟時的簡短導覽（可左右滑、可略過），看完記在 localStorage；設定 →「使用說明」可以重看
import { h } from './util.js';

const SEEN = 'tarot-tour-seen';

// 每頁一張真實畫面的截圖（示範資料）；hl 是要框起來的地方，單位是截圖的像素 [x, y, 寬, 高]
const PAGES = [
  { shot: 'home', size: [500, 900], hl: [399, 760, 76, 76], round: true, title: '歡迎來到塔羅日記',
    text: '每一次占卜的照片、牌、問題和解析都記在同一頁，日後回頭看。右下角的「＋」可以記錄占卜、在 app 裡抽牌或寫日記。' },
  { shot: 'editor', size: [500, 600], hl: [12, 56, 461, 322], title: '請 AI 幫你解析',
    text: '用自己的牌抽完，選「記錄實體占卜」。按「複製提示詞」連同照片貼給你用的 AI，再把 AI 的回覆貼回來，牌、標題和解析會自動填好。' },
  { shot: 'fan', size: [500, 790], hl: [8, 436, 484, 190], title: '沒帶牌也能抽',
    text: '選「app 抽牌」：寫下問題、選 1 到 3 張，按住牌堆洗牌、切牌，再從扇形裡挑牌翻開。' },
  { shot: 'detail', size: [500, 840], hl: [12, 682, 461, 101], title: '一次占卜，一頁看完',
    text: '照片、抽到的牌和位置、AI 整理的重點都在同一頁。下方可以切換解析、我的補充，和後來實際發生的事。' },
  { shot: 'calendar', size: [500, 840], hl: [12, 60, 461, 48], title: '回頭看你的日記',
    text: '日記頁可以切換時間軸、月曆和年度，也能搜尋，或依標籤、某張牌篩選。牌庫可以看每張牌的意思和出現過幾次。' },
  { shot: 'fortune', size: [485, 900], hl: [266, 847, 74, 50], title: '看看今年和這個月',
    text: '到「運勢」填生日，就能看星座、八字和紫微的本命、今年和每個月的解讀。第一次看，建議從星座的本命開始。生日只存在這支手機。' },
  { shot: 'settings', size: [500, 380], hl: [12, 168, 461, 116], title: '加到主畫面，記得備份',
    text: '在 Safari 按分享鈕 →「加入主畫面」，就能像 app 一樣離線使用。日記只存在這支手機，請定期到「設定」匯出備份，存到雲端。' },
];

const pct = (v, total) => `${(v / total * 100).toFixed(2)}%`;

// 一張畫面截圖加上框線，導覽和使用說明共用
export function screenShot(name, size, hl, round, zoom = false) {
  const [w, h0] = size;
  const src = `img/guide/${name}.webp`;
  const box = h(zoom ? 'button' : 'div', { class: 'shot', style: { '--ar': String(w / h0) }, ...(zoom ? { 'aria-label': '放大畫面', onclick: () => zoomShot(src) } : {}) },
    h('img', { src, alt: '', width: w, height: h0 }));
  if (hl) {
    const [x, y, bw, bh] = hl;
    box.append(h('div', { class: 'shot-hl' + (round ? ' round' : ''), style: { left: pct(x, w), top: pct(y, h0), width: pct(bw, w), height: pct(bh, h0) } }));
  }
  return box;
}

// 使用說明裡點截圖放大看，點任何地方關閉
function zoomShot(src) {
  const close = () => { ov.remove(); document.body.classList.remove('no-scroll'); };
  const ov = h('div', { class: 'shot-zoom', role: 'dialog', 'aria-label': '畫面放大', onclick: close }, h('img', { src, alt: '' }));
  document.body.append(ov);
  document.body.classList.add('no-scroll');
}

export function tourSeen() { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } }

export function showTour() {
  if (document.querySelector('.tour')) return;
  const done = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* 無痕模式 */ } overlay.remove(); document.body.classList.remove('no-scroll'); };
  const track = h('div', { class: 'tour-track' });
  const dots = h('div', { class: 'tour-dots' });
  const next = h('button', { class: 'btn primary block', 'aria-label': '下一步' }, '下一步');
  const skip = h('button', { class: 'tour-skip', onclick: done }, '略過');
  PAGES.forEach((p, i) => {
    const art = h('div', { class: 'tour-art' }, screenShot(p.shot, p.size, p.hl, p.round));
    track.append(h('section', { class: 'tour-page', 'aria-label': `第 ${i + 1} 頁，共 ${PAGES.length} 頁` }, art, h('h2', { class: 'serif' }, p.title), h('p', {}, p.text)));
    dots.append(h('span', { class: 'dot' }));
  });
  const page = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const update = () => {
    const i = page();
    [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
    next.textContent = i === PAGES.length - 1 ? '開始使用' : '下一步';
    skip.style.visibility = i === PAGES.length - 1 ? 'hidden' : 'visible';
  };
  track.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  next.addEventListener('click', () => {
    const i = page();
    if (i >= PAGES.length - 1) done();
    else track.scrollTo({ left: (i + 1) * track.clientWidth, behavior: 'smooth' });
  });
  const overlay = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'true', 'aria-label': '使用導覽' },
    h('div', { class: 'tour-top' }, skip), track, h('div', { class: 'tour-bottom' }, dots, next));
  document.body.append(overlay);
  document.body.classList.add('no-scroll');
  update();
}
