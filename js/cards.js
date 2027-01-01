// 78 張牌、牌陣、牌名比對（移植自原生版 CardCatalog、Spread、CardNameMatcher）
import { h } from './util.js';
import { deckImage } from './decks.js';
import { lightbox } from './viewer.js';

export let CARDS = [];
export let SPREADS = [];
const byId = new Map();

export async function loadCatalog() {
  const [cards, spreads] = await Promise.all([
    fetch('data/cards.json').then((r) => r.json()),
    fetch('data/spreads.json').then((r) => r.json()),
  ]);
  CARDS = cards;
  SPREADS = spreads;
  for (const c of cards) byId.set(c.id, c);
}

export const card = (id) => byId.get(id);
/** 牌面和牌背的圖片跟著目前選的牌組 */
export const cardImage = (id) => deckImage(id);
export const backImage = () => deckImage('back');
export const RWS = 'rws';
export const OTHER = 'other';
export const KNOWN_OTHER_DECKS = ['靈魂之聲神諭卡', '月亮女神牌'];
export const TAG_PRESETS = ['感情', '工作', '自我', '人際', '財務', '健康'];
export const SUITS = [
  { id: 'major', name: '大牌' },
  { id: 'wands', name: '權杖' },
  { id: 'cups', name: '聖杯' },
  { id: 'swords', name: '寶劍' },
  { id: 'pentacles', name: '錢幣' },
];

/** 紀錄裡一張牌的顯示名稱 */
export function cardName(c) {
  if (c.deckID === OTHER || !card(c.cardID)) return c.customName || '（未命名）';
  return card(c.cardID).nameZh;
}

/** 牌的小圖：塔羅用 1909 原圖，其他牌組用文字卡 */
export function cardThumb(c, { faceDown = false } = {}) {
  if (faceDown) return h('div', { class: 'tcard back', 'aria-label': '牌背' }, h('img', { src: backImage(), alt: '' }));
  if (c.deckID === OTHER || !card(c.cardID)) {
    return h('div', { class: 'tcard text', 'aria-label': cardName(c) },
      c.customName || '？', c.deckName ? h('span', { class: 'deck' }, c.deckName) : null);
  }
  return h('div', { class: 'tcard' + (c.isReversed ? ' rev' : ''), 'aria-label': cardName(c) + (c.isReversed ? '（逆位）' : '') },
    h('img', { src: cardImage(c.cardID), alt: '', loading: 'lazy', decoding: 'async' }));
}

/** 有牌圖可以放大（自己打字的神諭卡等只有文字，沒有圖） */
export const hasCardImage = (c) => c.deckID !== OTHER && !!card(c.cardID);
/** 把一張牌放大看，逆位照樣倒著；withMeaning 會在下方放「看牌義」 */
export function zoomCard(c, { withMeaning = false } = {}) {
  lightbox(cardImage(c.cardID), {
    alt: cardName(c) + (c.isReversed ? '（逆位）' : ''),
    reversed: !!c.isReversed,
    link: withMeaning ? { href: `#/card/${c.cardID}`, text: `看「${cardName(c)}」的牌義 ›` } : null,
  });
}

// ---- 牌陣 ----
export const FREE_PREFIX = 'free-';
export const MAX_FREE = 15;
export const CARD_ASPECT = 1429 / 825;

export function freeSpread(count, labels = []) {
  count = Math.min(Math.max(count, 1), MAX_FREE);
  const columns = count <= 4 ? count : count <= 6 ? 3 : 4;
  const rows = Math.ceil(count / columns);
  const cardWidth = columns === 1 ? 0.3 : Math.min(0.26, 0.9 / columns - 0.035);
  const spacing = cardWidth * 1.22;
  const rowHeight = cardWidth * CARD_ASPECT * 1.12;
  const positions = [];
  for (let offset = 0; offset < count; offset++) {
    const row = Math.floor(offset / columns);
    const inRow = Math.min(columns, count - row * columns);
    const column = offset % columns;
    positions.push({
      index: offset + 1,
      name: labels[offset] || '',
      meaning: '',
      x: 0.5 + (column - (inRow - 1) / 2) * spacing,
      y: (row + 0.5) / rows,
      rotation: 0,
    });
  }
  return { id: FREE_PREFIX + count, name: count === 1 ? '單張' : `${count} 張`, summary: '', aspectRatio: 1 / (rowHeight * rows), cardWidth, positions };
}

export function spreadById(id) {
  if (id?.startsWith(FREE_PREFIX)) return freeSpread(parseInt(id.slice(FREE_PREFIX.length), 10) || 1);
  return SPREADS.find((s) => s.id === id);
}

// ---- 牌名比對 ----
export function normalize(raw) {
  let text = String(raw || '').normalize('NFKC').toLowerCase();
  text = text.replace(/[\s\p{P}\p{S}]/gu, '');
  if (text.startsWith('the') && text.length > 3) text = text.slice(3);
  if (text.endsWith('牌') && !text.endsWith('王牌') && !text.endsWith('首牌')) text = text.slice(0, -1);
  return text;
}

const SUIT_ALIASES = [
  ['wands', ['權杖', '魔杖', '手杖', '木杖', 'wands', 'wand', 'rods', 'staves']],
  ['cups', ['聖杯', 'cups', 'cup', 'chalices']],
  ['swords', ['寶劍', 'swords', 'sword']],
  ['pentacles', ['錢幣', '金幣', '星幣', '硬幣', '五角星', '五芒星', 'pentacles', 'pentacle', 'coins', 'disks']],
];
const RANK_ALIASES = [
  [14, ['國王', 'king']],
  [13, ['皇后', '王后', '女王', 'queen']],
  [12, ['騎士', 'knight']],
  [11, ['侍者', '侍從', '隨從', '侍衛', '男僕', '公主', 'page', 'princess']],
  [10, ['十', '10', 'ten']],
  [1, ['王牌', '首牌', 'ace', '一', '1']],
  [2, ['二', '兩', '2', 'two']],
  [3, ['三', '3', 'three']],
  [4, ['四', '4', 'four']],
  [5, ['五', '5', 'five']],
  [6, ['六', '6', 'six']],
  [7, ['七', '7', 'seven']],
  [8, ['八', '8', 'eight']],
  [9, ['九', '9', 'nine']],
];
const MAJOR_ALIASES = [
  [0, ['愚者', '愚人', 'fool']],
  [1, ['魔術師', '魔法師', 'magician']],
  [2, ['女祭司', '女教皇', '女祭師', 'highpriestess', 'priestess']],
  [3, ['皇后', '女皇', '女帝', 'empress']],
  [4, ['皇帝', 'emperor']],
  [5, ['教皇', '教宗', '大祭司', 'hierophant']],
  [6, ['戀人', '戀人們', '情人', '情侶', 'lovers', 'lover']],
  [7, ['戰車', 'chariot']],
  [8, ['力量', 'strength']],
  [9, ['隱士', '隱者', 'hermit']],
  [10, ['命運之輪', '命運輪', '命運輪盤', 'wheeloffortune', 'wheel']],
  [11, ['正義', 'justice']],
  [12, ['吊人', '倒吊人', '倒吊者', '懸吊者', '吊者', 'hangedman']],
  [13, ['死神', '死亡', 'death']],
  [14, ['節制', 'temperance']],
  [15, ['惡魔', 'devil']],
  [16, ['高塔', '塔', 'tower']],
  [17, ['星星', '星', 'star']],
  [18, ['月亮', '月', 'moon']],
  [19, ['太陽', 'sun']],
  [20, ['審判', 'judgement', 'judgment']],
  [21, ['世界', 'world']],
];

export function matchCardName(raw) {
  const text = normalize(raw);
  if (!text) return null;
  const exact = CARDS.find((c) => normalize(c.nameZh) === text || normalize(c.nameEn) === text);
  if (exact) return exact;
  for (const [suit, aliases] of SUIT_ALIASES) {
    const alias = aliases.find((a) => text.includes(a));
    if (!alias) continue;
    let rest = text.split(alias).join('');
    for (const filler of ['of', '之', '的', '牌']) rest = rest.split(filler).join('');
    let n = null;
    if (rest === '王' || rest === '首' || rest === 'a') n = 1;
    else n = RANK_ALIASES.find(([, list]) => list.includes(rest))?.[0] ?? null;
    if (n !== null) return card(`${suit}-${String(n).padStart(2, '0')}`) || null;
    break;
  }
  const major = MAJOR_ALIASES.find(([, list]) => list.includes(text));
  if (major) return card(`major-${String(major[0]).padStart(2, '0')}`) || null;
  return null;
}
