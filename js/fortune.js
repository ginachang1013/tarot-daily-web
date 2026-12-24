// 八字流月的資料層：生日（只存在這支手機的 kv）、曆法庫、句子，加上快取
import { kvGet, kvSet } from './db.js';
import { loadLunar, natalChart, monthsOfYear, scorePillar } from './bazi.js';

const BIRTH_KEY = 'birthProfile';
let texts = null;
const yearCache = new Map();

export const getBirth = () => kvGet(BIRTH_KEY);
export const setBirth = (b) => kvSet(BIRTH_KEY, b);

export async function loadTexts() {
  if (!texts) texts = await (await fetch('data/bazi-texts.json')).json();
  return texts;
}

/** { lib, birth, chart } ；沒設定生日時 chart 是 null */
export async function loadFortune() {
  const [lib, birth] = await Promise.all([loadLunar(), getBirth()]);
  return { lib, birth: birth || null, chart: birth?.date ? natalChart(lib, birth) : null };
}

export function yearMonths(lib, year) {
  if (!yearCache.has(year)) yearCache.set(year, monthsOfYear(lib, year));
  return yearCache.get(year);
}

/** 跟某個西曆月份重疊的流月（通常兩段） */
export function monthsInGregorian(lib, y, m) {
  const from = new Date(y, m, 1), to = new Date(y, m + 1, 1);
  return [...yearMonths(lib, y - 1), ...yearMonths(lib, y)].filter((x) => x.start < to && x.end > from);
}

export const score = (chart, gz) => (chart ? scorePillar(chart, gz) : null);
