// 牌庫：78 張牌的牌義與故事，以及每張牌在日記裡出現過幾次
import { CARDS, SUITS, card, cardThumb, zoomCard, OTHER } from '../cards.js';
import { allEntries } from '../db.js';
import { h, add, fmtDate, fill } from '../util.js';
import { displayDate, heading } from '../model.js';
import { back } from '../nav.js';
import { TOPICS, loadTopicMeanings } from '../quick.js';

const ELEMENT = { fire: '火', water: '水', air: '風', earth: '土' };
let suitFilter = 'major';
let topicPick = '感情';

function usage(entries) {
  const m = new Map();
  for (const e of entries) {
    const seen = new Set();
    for (const c of e.reading?.cards || []) {
      if (c.deckID === OTHER || !c.cardID || seen.has(c.cardID)) continue;
      seen.add(c.cardID);
      if (!m.has(c.cardID)) m.set(c.cardID, []);
      m.get(c.cardID).push({ entry: e, reversed: c.isReversed });
    }
  }
  return m;
}

export async function render(root, params, path) {
  const entries = await allEntries();
  const used = usage(entries);
  if (path.startsWith('/card/')) return renderCard(root, params[0], used);

  const grid = h('div', { class: 'lib-grid' });
  const seg = h('div', { class: 'seg' });
  const draw = () => {
    fill(seg, ...SUITS.map((s) => h('button', { class: suitFilter === s.id ? 'on' : '', onclick: () => { suitFilter = s.id; draw(); } }, s.name)));
    const list = CARDS.filter((c) => (c.arcana === 'major' ? 'major' : c.suit) === suitFilter);
    fill(grid, ...list.map((c) => {
      const n = used.get(c.id)?.length || 0;
      return h('a', { href: `#/card/${c.id}` }, cardThumb({ deckID: 'rws', cardID: c.id }), c.nameZh, n ? h('span', { class: 'cnt' }, `出現過 ${n} 次`) : h('span', { class: 'cnt' }, ' '));
    }));
  };
  draw();
  root.append(h('div', { class: 'topbar' }, h('h1', {}, '牌庫')), seg, h('div', { style: { height: '14px' } }), grid);
}

function renderCard(root, id, used) {
  const c = card(id);
  const nav = h('div', { class: 'navbar' }, h('button', { class: 'nb', onclick: () => back('/library') }, '‹ 返回'), h('div', { class: 'title' }, c ? c.nameZh : ''), h('span', { class: 'nb' }));
  if (!c) { root.append(nav, h('div', { class: 'empty' }, '找不到這張牌。')); return; }
  const list = used.get(id) || [];
  const facts = [];
  if (c.element) facts.push(['元素', ELEMENT[c.element] || c.element]);
  if (c.astrology) facts.push(['占星', c.astrology]);
  if (c.numerology) facts.push(['數字', c.numerology]);
  const reversedCount = list.filter((x) => x.reversed).length;

  // 分類牌義：依問題類別看正逆位
  const topicBox = h('div');
  loadTopicMeanings().then((all) => {
    const m = all?.[id];
    if (!m) return;
    const seg = h('div', { class: 'seg topic-seg', role: 'tablist' });
    const body = h('div', { class: 'panel' });
    const draw = () => {
      fill(seg, ...TOPICS.map((t) => h('button', { class: topicPick === t ? 'on' : '', role: 'tab', 'aria-selected': String(topicPick === t), id: 'cardTopic-' + t, onclick: () => { topicPick = t; draw(); } }, t)));
      const [up, rev] = m[topicPick] || ['', ''];
      fill(body,
        h('div', { class: 'topic-line' }, h('b', {}, '正位'), h('p', {}, up)),
        h('div', { class: 'topic-line rev' }, h('b', {}, '逆位'), h('p', {}, rev)));
    };
    draw();
    fill(topicBox, h('div', { class: 'section-title' }, '分類牌義'), seg, body);
  }).catch(() => {});

  add(root, nav,
    h('div', { class: 'card-hero' }, h('button', { class: 'zoom-btn', 'aria-label': `放大${c.nameZh}`, onclick: () => zoomCard({ deckID: 'rws', cardID: id }) }, cardThumb({ deckID: 'rws', cardID: id }))),
    h('div', { class: 'center' }, h('h2', { style: { margin: '0', fontSize: '24px' } }, c.nameZh), h('div', { class: 'muted small' }, c.nameEn)),
    h('div', { class: 'section-title' }, '正位'),
    h('div', { class: 'panel' }, h('div', { class: 'kw' }, ...c.uprightKeywords.map((k) => h('span', {}, k))), h('p', { style: { margin: '6px 0 0' } }, c.upright)),
    h('div', { class: 'section-title' }, '逆位'),
    h('div', { class: 'panel' }, h('div', { class: 'kw rev' }, ...c.reversedKeywords.map((k) => h('span', {}, k))), h('p', { style: { margin: '6px 0 0' } }, c.reversed)),
    topicBox,
    facts.length ? h('div', { class: 'section-title' }, '對應') : null,
    facts.length ? h('div', { class: 'panel' }, h('dl', { class: 'facts', style: { margin: 0 } }, ...facts.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))) : null,
    c.symbols?.length ? h('div', { class: 'section-title' }, '畫面裡的象徵') : null,
    c.symbols?.length ? h('div', { class: 'panel' }, h('ul', { style: { margin: 0, paddingLeft: '1.2em' } }, ...c.symbols.map((s) => h('li', {}, s)))) : null,
    c.story ? h('div', { class: 'section-title' }, '故事') : null,
    c.story ? h('div', { class: 'panel', style: { whiteSpace: 'pre-wrap' } }, c.story) : null,
    h('div', { class: 'section-title' }, list.length ? `在日記裡出現過 ${list.length} 次${reversedCount ? `（逆位 ${reversedCount} 次）` : ''}` : '日記裡還沒有出現過'),
    list.length ? h('div', { class: 'list' }, ...list.map(({ entry, reversed }) => h('a', { class: 'item', href: `#/entry/${entry.id}` },
      h('div', { style: { minWidth: 0, flex: 1 } },
        h('div', { class: 'serif', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, heading(entry)),
        h('div', { class: 'muted small' }, fmtDate(displayDate(entry)) + (reversed ? '・逆位' : ''))),
      h('span', { class: 'chev' }, '›')))) : null);
}
