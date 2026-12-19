// 牌組：內建牌組（data/decks.json，圖片跟網站放在一起）和自訂牌組（使用者自己的照片，只存在這支手機）。
// 目前選的牌組決定抽牌、日記、牌庫看到的牌面；某張牌沒有圖時，用偉特牌補。
import { listCustomDecks, saveCustomDeck, putDeckImages, getDeckImages, deleteCustomDeck } from './db.js';

export const BASE_DECK = 'rws1909';
const PREF = 'tarot-current-deck';
let builtin = [{ id: BASE_DECK, name: '偉特牌（1909 原版）', path: 'img/cards/', ext: 'webp', cards: 'all' }];
let custom = [];
let currentId = BASE_DECK;
let urls = new Map(); // 目前是自訂牌組時：牌ID → 圖片網址
const listeners = new Set();
export const onDeckChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

const baseUrl = (id) => `img/cards/${id}.webp`;

export async function loadDecks() {
  try {
    const list = await fetch('data/decks.json').then((r) => r.json());
    if (Array.isArray(list) && list.length) builtin = list;
  } catch { /* 讀不到就只有偉特牌 */ }
  custom = await listCustomDecks().catch(() => []);
  let want = BASE_DECK;
  try { want = localStorage.getItem(PREF) || BASE_DECK; } catch { /* 無痕模式 */ }
  await useDeck(findDeck(want) ? want : BASE_DECK, { silent: true });
}

export const allDecks = () => [...builtin.map((d) => ({ ...d, builtin: true })), ...custom.map((d) => ({ ...d, builtin: false }))];
export const findDeck = (id) => allDecks().find((d) => d.id === id);
export const currentDeck = () => findDeck(currentId) || findDeck(BASE_DECK);
export const customDecks = () => custom;

export async function useDeck(id, { silent = false } = {}) {
  const deck = findDeck(id) || findDeck(BASE_DECK);
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls = new Map();
  if (!deck.builtin) {
    const images = await getDeckImages(deck.id);
    for (const [k, blob] of images) urls.set(k, URL.createObjectURL(blob));
  }
  currentId = deck.id;
  try { localStorage.setItem(PREF, deck.id); } catch { /* 無痕模式 */ }
  if (!silent) listeners.forEach((fn) => fn());
}

/** 某張牌（或 back）在某個內建牌組裡的網址，沒有就回傳 null */
function builtinUrl(deck, key) {
  if (deck.cards !== 'all' && !(deck.cards || []).includes(key)) return null;
  return `${deck.path}${key}.${deck.ext || 'webp'}`;
}

/** 目前牌組的牌面網址；key 是牌ID 或 back */
export function deckImage(key) {
  const deck = currentDeck();
  if (deck.builtin) return builtinUrl(deck, key) || baseUrl(key);
  return urls.get(key) || baseUrl(key);
}

// ---- 自訂牌組的編輯 ----
export async function createCustomDeck(name) {
  const id = 'custom-' + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const deck = { id, name: name.trim() || '我的牌組', createdAt: new Date().toISOString(), cardIds: [] };
  await saveCustomDeck(deck);
  custom = await listCustomDecks();
  return deck;
}

export async function renameCustomDeck(id, name) {
  const d = custom.find((x) => x.id === id);
  if (!d) return;
  d.name = name.trim() || d.name;
  await saveCustomDeck(d);
}

/** images：{ 牌ID: Blob 或 null } */
export async function setCustomImages(id, images) {
  const d = custom.find((x) => x.id === id);
  if (!d) return;
  await putDeckImages(id, images);
  const have = new Set(d.cardIds);
  for (const [k, b] of Object.entries(images)) { if (b) have.add(k); else have.delete(k); }
  d.cardIds = [...have];
  await saveCustomDeck(d);
  if (currentId === id) await useDeck(id);
}

export async function removeCustomDeck(id) {
  await deleteCustomDeck(id);
  custom = await listCustomDecks();
  if (currentId === id) await useDeck(BASE_DECK);
}

/** 匯入備份時加回來：已經有同 ID 的牌組就只補圖片 */
export async function restoreCustomDeck(meta, images) {
  if (!custom.find((x) => x.id === meta.id)) {
    await saveCustomDeck({ id: meta.id, name: meta.name || '我的牌組', createdAt: meta.createdAt || new Date().toISOString(), cardIds: [] });
    custom = await listCustomDecks();
  }
  await setCustomImages(meta.id, images);
}
