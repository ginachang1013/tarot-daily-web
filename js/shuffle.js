// 洗牌、切牌、收牌的純邏輯（照原生版 DeckShuffler）。陣列第 0 張是牌頂。
import { CARDS } from './cards.js';
import { kvGet, kvSet } from './db.js';

const DECK_KEY = 'deck';

export function rand() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}
const randInt = (n) => Math.floor(rand() * n);

export const newDeck = () => CARDS.map((c) => ({ id: c.id, isReversed: false }));

/** 上面那疊的張數，依二項分布 B(n, 1/2) */
export function cutPoint(n) {
  let t = 0;
  for (let i = 0; i < n; i++) if (rand() < 0.5) t++;
  return t;
}

export const turned = (pile) => pile.slice().reverse().map((c) => ({ id: c.id, isReversed: !c.isReversed }));

/** GSR riffle；turnTopHalf 時先把上面那疊轉 180°（逆位的來源） */
export function riffle(deck, turnTopHalf) {
  const split = cutPoint(deck.length);
  let top = deck.slice(0, split);
  const bottom = deck.slice(split);
  if (turnTopHalf) top = turned(top);
  const out = [];
  let i = 0, j = 0;
  while (i < top.length || j < bottom.length) {
    const rt = top.length - i, rb = bottom.length - j;
    if (randInt(rt + rb) < rt) out.push(top[i++]);
    else out.push(bottom[j++]);
  }
  return { deck: out, split };
}

export const cut = (deck, index) => (index > 0 && index < deck.length ? deck.slice(index).concat(deck.slice(0, index)) : deck);

export const collect = (drawn, remaining) => drawn.concat(remaining);

export async function loadDeck() {
  const saved = await kvGet(DECK_KEY);
  const ids = new Set(CARDS.map((c) => c.id));
  if (Array.isArray(saved) && saved.length === ids.size && saved.every((c) => ids.has(c.id))) return saved;
  return newDeck();
}
export const saveDeck = (deck) => kvSet(DECK_KEY, deck);
export const resetDeck = () => kvSet(DECK_KEY, newDeck());

/** 一次抽牌的狀態（照原生版 DrawSession） */
export class DrawSession {
  constructor(deck, spread) {
    this.startDeck = deck;
    this.deck = deck;
    this.spread = spread; // {positions:[{index,name,meaning}], ...}
    this.riffleCount = 0;
    this.autoTurnDone = false; // 第一次 riffle 50% 自動轉半疊
    this.turnNext = false;
    this.lastTurned = false;
    this.cutIndex = null;
    this.drawn = []; // {card:{id,isReversed}, deckIndex, positionIndex, flipped}
    this.includeBottom = false;
  }
  riffleOnce() {
    let turn = this.turnNext;
    if (!this.autoTurnDone) {
      this.autoTurnDone = true;
      if (rand() < 0.5) turn = true;
    }
    const r = riffle(this.deck, turn);
    this.deck = r.deck;
    this.riffleCount++;
    this.turnNext = false;
    this.lastTurned = turn;
    return { turned: turn, split: r.split };
  }
  doCut(index) {
    this.cutIndex = index;
    this.deck = cut(this.deck, index);
  }
  get positions() { return this.spread.positions; }
  /** 下一個還沒放牌的位置 */
  get nextPosition() {
    const used = new Set(this.drawn.map((d) => d.positionIndex));
    return this.positions.find((p) => !used.has(p.index)) || null;
  }
  isTaken(deckIndex) { return this.drawn.some((d) => d.deckIndex === deckIndex); }
  draw(deckIndex, positionIndex) {
    if (this.isTaken(deckIndex)) return null;
    const d = { card: this.deck[deckIndex], deckIndex, positionIndex, flipped: false };
    this.drawn.push(d);
    return d;
  }
  putBack(positionIndex) {
    const i = this.drawn.findIndex((d) => d.positionIndex === positionIndex && !d.flipped);
    if (i >= 0) this.drawn.splice(i, 1);
  }
  flip(positionIndex) {
    const d = this.drawn.find((x) => x.positionIndex === positionIndex);
    if (d) d.flipped = true;
  }
  get complete() { return this.drawn.length === this.positions.length; }
  get allFlipped() { return this.complete && this.drawn.every((d) => d.flipped); }
  /** 底牌：切牌後牌堆最底下、沒被抽走的那張 */
  get bottomCard() {
    for (let i = this.deck.length - 1; i >= 0; i--) if (!this.isTaken(i)) return this.deck[i];
    return null;
  }
  /** 收牌後的牌組：抽出的牌依抽取順序疊回牌頂 */
  finalDeck() {
    const drawnCards = this.drawn.map((d) => d.card);
    const remaining = this.deck.filter((_, i) => !this.isTaken(i));
    return collect(drawnCards, remaining);
  }
}
