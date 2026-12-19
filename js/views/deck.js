// 自訂牌組：名稱、牌背、78 張牌的圖片。圖片只存在這支手機，沒放的牌用偉特牌補。
import { CARDS, SUITS, matchCardName, card } from '../cards.js';
import { findDeck, currentDeck, useDeck, renameCustomDeck, setCustomImages, removeCustomDeck, BASE_DECK } from '../decks.js';
import { getDeckImages } from '../db.js';
import { processCardImage } from '../photo.js';
import { go, back } from '../nav.js';
import { h, fill, toast, confirmSheet } from '../util.js';

/** 從檔名認牌：back／牌背、牌 ID（cups-01）、中英文牌名（愚者、The Fool、聖杯一） */
export function keyFromFilename(filename) {
  const base = filename.replace(/\.[a-z0-9]+$/i, '').trim();
  const low = base.toLowerCase();
  if (low === 'back' || base === '牌背' || low === 'card-back') return 'back';
  const id = low.replace(/[_\s]+/g, '-');
  if (card(id)) return id;
  const m = matchCardName(base.replace(/[_-]+/g, ' ').replace(/^\d+\s+/, ''));
  return m ? m.id : null;
}

export async function render(root, params) {
  const [id] = params;
  const deck = findDeck(id);
  const nav = h('div', { class: 'navbar' }, h('button', { class: 'nb', onclick: () => back('/settings') }, '‹ 設定'),
    h('div', { class: 'title' }, deck ? deck.name : ''), h('span', { class: 'nb' }));
  if (!deck || deck.builtin) { root.append(nav, h('div', { class: 'empty' }, '找不到這套自訂牌組。')); return; }

  let images = await getDeckImages(id); // 牌ID → Blob
  let urls = new Map();
  const makeUrls = () => { for (const u of urls.values()) URL.revokeObjectURL(u); urls = new Map([...images].map(([k, b]) => [k, URL.createObjectURL(b)])); };
  makeUrls();

  const status = h('div');
  const grid = h('div');
  const nameInput = h('input', { class: 'input', value: deck.name, maxlength: '30' });
  nameInput.addEventListener('change', async () => {
    await renameCustomDeck(id, nameInput.value);
    fill(nav.querySelector('.title'), findDeck(id).name);
    toast('已改名');
  });

  // 一次選多張
  const multi = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden' });
  multi.addEventListener('change', async () => {
    const files = [...multi.files].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }));
    multi.value = '';
    if (!files.length) return;
    const matched = [], rest = [];
    for (const f of files) { const k = keyFromFilename(f.name); if (k && !matched.some((m) => m.k === k)) matched.push({ f, k }); else rest.push(f); }
    // 認不出牌名的，照順序放進還沒有圖的牌（依牌庫順序）
    const taken = new Set([...images.keys(), ...matched.map((m) => m.k)]);
    const empty = CARDS.map((c) => c.id).filter((k) => !taken.has(k));
    rest.forEach((f, i) => { if (empty[i]) matched.push({ f, k: empty[i], guessed: true }); });
    const skipped = files.length - matched.length;
    await addImages(matched, skipped);
  });

  async function addImages(list, skipped = 0) {
    const out = {};
    let failed = 0;
    for (let i = 0; i < list.length; i++) {
      fill(status, h('div', { class: 'ok', style: { marginTop: '8px' } }, `處理圖片中…（${i + 1}/${list.length}）`));
      try { out[list[i].k] = await processCardImage(list[i].f); } catch { failed++; }
    }
    await setCustomImages(id, out);
    images = await getDeckImages(id);
    makeUrls();
    drawGrid();
    const guessed = list.filter((x) => x.guessed && out[x.k]).length;
    const parts = [`放進 ${Object.keys(out).length} 張`];
    if (guessed) parts.push(`其中 ${guessed} 張檔名認不出牌名，照順序放進還沒有圖的牌，放錯可以點那張牌換掉`);
    if (failed) parts.push(`${failed} 張讀不到`);
    if (skipped) parts.push(`${skipped} 張沒有位置可放`);
    fill(status, h('div', { class: guessed || failed || skipped ? 'warn' : 'ok', style: { marginTop: '8px' } }, parts.join('，') + '。'));
  }

  function pickOne(key) {
    const input = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      input.remove();
      if (f) await addImages([{ f, k: key }]);
    });
    document.body.append(input);
    input.click();
  }

  async function removeOne(key) {
    await setCustomImages(id, { [key]: null });
    images = await getDeckImages(id);
    makeUrls();
    drawGrid();
  }

  function tile(key, label) {
    const has = urls.has(key);
    const src = has ? urls.get(key) : `img/cards/${key}.webp`;
    return h('div', { class: 'deck-tile' + (has ? '' : ' blank') },
      h('button', { class: 'pick', 'aria-label': `換「${label}」的圖`, onclick: () => pickOne(key) },
        h('div', { class: 'tcard' }, h('img', { src, alt: '', loading: 'lazy' })),
        h('span', {}, label)),
      has ? h('button', { class: 'rm', 'aria-label': `拿掉「${label}」的圖`, onclick: () => removeOne(key) }, '✕') : null);
  }

  function drawGrid() {
    const count = CARDS.filter((c) => urls.has(c.id)).length;
    fill(grid,
      h('div', { class: 'muted small', style: { margin: '4px 4px 10px' } }, `已放 ${count} / 78 張${urls.has('back') ? '，有牌背' : ''}。淡色的是還沒放、會用偉特牌補的牌。`),
      h('div', { class: 'section-title' }, '牌背'),
      h('div', { class: 'deck-grid' }, tile('back', '牌背')),
      ...SUITS.flatMap((s) => [
        h('div', { class: 'section-title' }, s.name),
        h('div', { class: 'deck-grid' }, ...CARDS.filter((c) => (c.arcana === 'major' ? 'major' : c.suit) === s.id).map((c) => tile(c.id, c.nameZh))),
      ]));
  }

  const inUse = currentDeck().id === id;
  root.append(nav,
    h('div', { class: 'field' }, h('label', {}, '牌組名稱'), nameInput),
    h('div', { class: 'stack', style: { marginTop: '12px' } },
      inUse ? h('div', { class: 'ok' }, '正在使用這套牌組') : h('button', { class: 'btn primary block', onclick: async () => { await useDeck(id); toast('已換成這套牌組'); go('/settings', { replace: true }); } }, '使用這套牌組'),
      h('button', { class: 'btn block', onclick: () => multi.click() }, '一次選多張圖片'),
      multi,
      h('p', { class: 'muted small', style: { margin: 0 } },
        '檔名寫牌名會自動對到那張牌，例如「愚者」「The Fool」「聖杯一」「cups-01」，牌背寫「back」或「牌背」。認不出來的會照順序放進還沒有圖的牌。也可以點下面任一張牌單獨換。圖片會從中間裁成牌的比例、縮小後存在這支手機裡，不會上傳。'),
      status),
    grid,
    h('div', { style: { height: '18px' } }),
    h('button', { class: 'btn block danger', onclick: async () => {
      const ok = await confirmSheet({ title: `刪除「${findDeck(id).name}」？`, message: '這套牌組的圖片會從這支手機刪掉，日記不受影響，會改用偉特牌顯示。', ok: '刪除', danger: true });
      if (!ok) return;
      await removeCustomDeck(id);
      toast('已刪除');
      go('/settings', { replace: true });
    } }, '刪除這套牌組'));
  drawGrid();
  return () => { for (const u of urls.values()) URL.revokeObjectURL(u); };
}

export { BASE_DECK };
