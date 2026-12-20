// 第一次開啟時的簡短導覽（可左右滑、可略過），看完記在 localStorage；設定 →「使用說明」可以重看
import { h } from './util.js';
import { cardImage, backImage } from './cards.js';

const SEEN = 'tarot-tour-seen';

const PAGES = [
  { art: () => [backImage(), cardImage('major-17'), backImage()], title: '歡迎來到塔羅日記',
    text: '把每一次塔羅占卜、牌、問題和解析記在同一頁，日後回頭看。資料只存在這支手機，不會上傳。' },
  { art: () => [backImage(), backImage(), backImage()], title: '沒帶牌也能抽',
    text: '右下角「＋」→「app 抽牌」：寫下問題、選 1 到 3 張（也可以改用牌陣、看底牌），按住牌堆洗牌、切牌，再從扇形裡挑牌翻開。' },
  { art: () => [cardImage('major-01'), cardImage('cups-03'), cardImage('major-19')], title: '請 AI 幫你解析',
    text: '用自己的牌抽完就選「記錄實體占卜」。按「複製提示詞」貼給你用的 AI（連同照片），再把 AI 的回覆整段貼回來，牌、標題、解析會自動填好。' },
  { art: () => [cardImage('major-02'), cardImage('major-21'), cardImage('major-18')], title: '回頭看你的日記',
    text: '日記頁有時間軸、月曆和年度三種看法，可以搜尋問題或解析，也能依標籤或某張牌篩選。牌庫可以看每張牌的意思和出現過幾次。' },
  { art: () => [cardImage('major-00'), cardImage('major-10'), cardImage('major-09')], title: '加到主畫面，記得備份',
    text: '在 Safari 按分享鈕 →「加入主畫面」，就能像 app 一樣離線使用。到「設定」可以換牌組、匯出備份檔，建議定期存到雲端。' },
];

export function tourSeen() { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } }

export function showTour() {
  if (document.querySelector('.tour')) return;
  const done = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* 無痕模式 */ } overlay.remove(); document.body.classList.remove('no-scroll'); };
  const track = h('div', { class: 'tour-track' });
  const dots = h('div', { class: 'tour-dots' });
  const next = h('button', { class: 'btn primary block', 'aria-label': '下一步' }, '下一步');
  const skip = h('button', { class: 'tour-skip', onclick: done }, '略過');
  PAGES.forEach((p, i) => {
    const art = h('div', { class: 'tour-art' }, ...p.art().map((src) => h('div', { class: 'tcard' }, h('img', { src, alt: '' }))));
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
