// 選牌面板：內建 78 張塔羅、或其他牌卡（只記牌組和牌名）
import { CARDS, SUITS, KNOWN_OTHER_DECKS, cardThumb } from './cards.js';
import { h, openSheet } from './util.js';

/** 選一張塔羅牌。exclude：已經用掉的牌 ID（一副牌不會有兩張一樣的） */
export function pickTarot({ title = '選牌', exclude = new Set() } = {}) {
  return new Promise((resolve) => {
    let picked = null;
    openSheet((close) => {
      const grid = h('div');
      const searchInput = h('input', { type: 'search', placeholder: '搜尋牌名（中英文都可以）' });
      const drawGrid = () => {
        const q = searchInput.value.trim().toLowerCase();
        grid.replaceChildren();
        for (const s of SUITS) {
          const cs = CARDS.filter((c) => (c.arcana === 'major' ? 'major' : c.suit) === s.id)
            .filter((c) => !q || c.nameZh.includes(q) || c.nameEn.toLowerCase().includes(q));
          if (!cs.length) continue;
          grid.append(h('div', { class: 'section-title' }, s.name), h('div', { class: 'picker-grid' }, ...cs.map((c) => {
            const used = exclude.has(c.id);
            return h('button', { disabled: used, style: used ? { opacity: 0.3 } : null, onclick: () => { picked = c.id; close(); } },
              cardThumb({ deckID: 'rws', cardID: c.id }), c.nameZh);
          })));
        }
      };
      searchInput.addEventListener('input', drawGrid);
      drawGrid();
      return h('div', {}, h('h3', { class: 'serif' }, title), h('div', { class: 'search' }, searchInput), grid);
    }, { full: true, onClose: () => resolve(picked) });
  });
}

/** 其他牌卡：神諭卡、月亮女神牌這類。回傳 { deckName, customName, subtitle } */
export function pickOther(defaults = {}) {
  return new Promise((resolve) => {
    let result = null;
    openSheet((close) => {
      const deck = h('input', { class: 'input', placeholder: '其他牌組名稱', value: defaults.deckName || KNOWN_OTHER_DECKS[0] });
      const name = h('input', { class: 'input', placeholder: '例如：釋放', value: defaults.customName || '' });
      const sub = h('input', { class: 'input', placeholder: '牌名下的小字（可留空）', value: defaults.subtitle || '' });
      const deckChips = h('div', { class: 'chips' }, ...KNOWN_OTHER_DECKS.map((d) => h('button', { class: 'chip', onclick: () => { deck.value = d; } }, d)));
      setTimeout(() => name.focus(), 250);
      return h('div', { class: 'stack' },
        h('h3', { class: 'serif' }, '其他牌卡'),
        h('p', { class: 'muted small', style: { margin: 0 } }, '神諭卡、月亮女神牌這類不是塔羅的牌，只記牌組和牌名，牌面看照片。'),
        h('div', { class: 'field' }, h('label', {}, '牌組'), deck, deckChips),
        h('div', { class: 'field' }, h('label', {}, '牌名'), name),
        h('div', { class: 'field' }, h('label', {}, '副標'), sub),
        h('button', { class: 'btn primary block', onclick: () => {
          if (!name.value.trim()) { name.focus(); return; }
          result = { deckName: deck.value.trim(), customName: name.value.trim(), subtitle: sub.value.trim() };
          close();
        } }, '加入'),
        h('button', { class: 'btn block', onclick: close }, '取消'));
    }, { onClose: () => resolve(result) });
  });
}
