// 紀錄的共用邏輯：顯示用日期、標題、年度判斷、搜尋
import { card, cardName } from './cards.js';
import { uuid } from './util.js';

export const ROLE_ORDER = { main: 0, jumper: 1, bottom: 2, other: 3 };
export const SOURCE_LABEL = { app: 'app 抽牌', physical: '實體牌' };

export const displayDate = (e) => new Date(e.reading?.readingDate || e.createdAt);

export function sortedCards(e) {
  return [...(e.reading?.cards || [])].sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.positionIndex - b.positionIndex);
}
export const mainCards = (e) => sortedCards(e).filter((c) => c.role === 'main');
export const bottomCard = (e) => (e.reading?.cards || []).find((c) => c.role === 'bottom');

/** 時間軸左邊那張牌：有底牌放底牌，沒有放第一張 */
export function thumbCard(e) {
  return bottomCard(e) || sortedCards(e)[0] || null;
}

/** 位置標籤；其他牌卡舊資料存的是牌組名，不當成標籤 */
export const cardLabel = (c) => (c.positionName === c.deckName ? '' : c.positionName || '');

export function heading(e) {
  if (!e.reading) return e.title || '日記';
  return e.reading.question || e.title || '（沒有寫問題）';
}

/** 問題下方的牌名：只列抽到的牌，逆位才標（逆） */
export function cardNamesLine(e) {
  return sortedCards(e).map((c) => cardName(c) + (c.isReversed ? '（逆）' : '')).join('、');
}

export const outcomeText = (e) => (e.reading?.followUps || []).map((f) => f.outcome).find((o) => o && o.trim()) || '';

const YEARLY = ['今年', '明年', '後年', '后年', '未來一年', '未来一年', '這一年', '新的一年', '一整年', '年度', '代表牌', '流年'];
export function yearlyByText(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  return YEARLY.some((k) => t.includes(k)) || /20\d{2}\s*年/.test(t);
}
export function isYearly(e) {
  if (e.yearlyOverride === true || e.yearlyOverride === false) return e.yearlyOverride;
  if (!e.reading) return false;
  return yearlyByText(e.reading.question || e.title);
}

export function matchesSearch(e, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [e.content, e.title, e.summary, ...(e.tags || [])];
  if (e.reading) {
    hay.push(e.reading.question, e.reading.analysis, outcomeText(e));
    for (const c of e.reading.cards || []) {
      const t = card(c.cardID);
      if (t && c.deckID !== 'other') hay.push(t.nameZh, t.nameEn);
      else hay.push(c.customName, c.subtitle, c.deckName);
    }
  }
  return hay.some((s) => String(s || '').toLowerCase().includes(q));
}

export function newEntry({ withReading = true, source = 'physical' } = {}) {
  const now = new Date().toISOString();
  return {
    id: uuid(), title: '', content: '', createdAt: now, updatedAt: now, summary: '', tags: [], yearlyOverride: null,
    reading: withReading ? {
      id: uuid(), question: '', readingDate: now, createdAt: now, spreadID: 'free-0', spreadName: '', source,
      analysis: '', analysisSource: '', seed: null, cards: [], followUps: [], photoCount: 0,
    } : null,
  };
}
