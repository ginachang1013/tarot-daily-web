// 進入點：載入牌義、路由、分頁列、離線快取
import { loadCatalog } from './cards.js';
import { loadDecks } from './decks.js';
import { requestPersist, uprightBottomCards } from './db.js';
import { h } from './util.js';
import { track } from './nav.js';
import { tourSeen, showTour } from './tour.js';

const routes = [
  [/^\/?$/, 'journal', () => import('./views/home.js')],
  [/^\/entry\/([^/]+)$/, 'journal', () => import('./views/detail.js')],
  [/^\/new\/(physical|diary|app)$/, 'journal', () => import('./views/editor.js')],
  [/^\/edit\/([^/]+)$/, 'journal', () => import('./views/editor.js')],
  [/^\/draw$/, 'journal', () => import('./views/draw.js')],
  [/^\/library$/, 'library', () => import('./views/library.js')],
  [/^\/card\/([^/]+)$/, 'library', () => import('./views/library.js')],
  [/^\/settings$/, 'settings', () => import('./views/settings.js')],
  [/^\/deck\/([^/]+)$/, 'settings', () => import('./views/deck.js')],
  [/^\/guide$/, 'settings', () => import('./views/guide.js')],
  [/^\/fortune$/, 'fortune', () => import('./views/fortune.js')],
  [/^\/fortune\/natal\/(astro|bazi|ziwei)$/, 'fortune', () => import('./views/fortune.js')],
  [/^\/fortune\/month\/(astro|bazi|ziwei)\/(\d{4}-\d{2}-\d{2})$/, 'fortune', () => import('./views/fortune.js')],
  [/^\/fortune\/decade\/(astro|bazi|ziwei)\/(\d+)$/, 'fortune', () => import('./views/fortune.js')],
  [/^\/fortune\/year\/(astro|bazi|ziwei)\/(\d{4})$/, 'fortune', () => import('./views/fortune.js')],
];

// 不讓頁面被放大。iOS 的 Safari 不理會 user-scalable=no，所以把捏合手勢擋掉；
// 萬一還是放大了，換畫面時把縮放拉回 1。
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
export function resetZoom() {
  const vv = window.visualViewport;
  if (!vv || vv.scale <= 1.01) return;
  const meta = document.querySelector('meta[name=viewport]');
  const content = meta.getAttribute('content');
  meta.setAttribute('content', content.replace('maximum-scale=1', 'maximum-scale=1.0001'));
  requestAnimationFrame(() => meta.setAttribute('content', content));
}
window.visualViewport?.addEventListener('resize', () => { if (window.visualViewport.scale > 1.01) setTimeout(resetZoom, 400); });

const view = document.getElementById('view');
let cleanup = null;
let renderToken = 0;
const scrollMemory = new Map();
let currentPath = null;

async function render() {
  const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  if (currentPath) scrollMemory.set(currentPath, window.scrollY);
  currentPath = path;
  resetZoom();
  track(path);
  const token = ++renderToken;
  const match = routes.find(([re]) => re.test(path)) || routes[0];
  const [re, tab, load] = match;
  const params = path.match(re)?.slice(1) || [];
  document.querySelectorAll('#tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  document.getElementById('sheet-root').innerHTML = '';
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  document.body.classList.remove('fullscreen');
  try {
    const mod = await load();
    if (token !== renderToken) return;
    view.replaceChildren();
    cleanup = await mod.render(view, params, path);
    if (token !== renderToken) return;
    window.scrollTo(0, scrollMemory.get(path) || 0);
  } catch (err) {
    console.error(err);
    view.replaceChildren(h('div', { class: 'empty' }, '畫面載入失敗：' + (err?.message || err)));
  }
}

async function start() {
  try {
    await loadCatalog();
  } catch (err) {
    view.replaceChildren(h('div', { class: 'empty' }, '牌義資料讀不到，請確認網路後重新整理。'));
    return;
  }
  try { await loadDecks(); } catch (err) { console.warn('牌組', err); }
  try { await uprightBottomCards(); } catch (err) { console.warn('底牌轉正', err); }
  window.addEventListener('hashchange', render);
  // 點目前所在的分頁：回到該分頁的第一層
  document.querySelectorAll('#tabbar a').forEach((a) => a.addEventListener('click', (e) => {
    if (a.getAttribute('href') === location.hash || (a.dataset.tab === 'journal' && !location.hash)) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }));
  render();
  if (!tourSeen()) setTimeout(showTour, 300);
  requestPersist();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker', e));
    // 新版裝好後自動重新載入；正在記錄或抽牌時先不打斷，回到其他頁面再換
    const hadController = !!navigator.serviceWorker.controller;
    let pending = false;
    const busyRoute = () => /^#\/(new|edit|draw)/.test(location.hash);
    const reloadWhenSafe = () => { if (pending && !busyRoute()) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || pending) return;
      pending = true;
      reloadWhenSafe();
    });
    window.addEventListener('hashchange', reloadWhenSafe);
  }
}

start();
