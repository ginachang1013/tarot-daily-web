// 運勢層：八字、星座各自包成同一組介面，日記的月曆、年度、時間軸、紀錄頁只跟這個介面打交道。
//   periodsInMonth(y, m)   跟這個西曆月重疊的段落（八字是節氣月，星座就是這個西曆月）
//   periodAt(date)         某時間點所在的段落
//   detail(period)         段落的等級、解讀、計分明細、天象
//   dayMarks(y, m)         月曆格子上的小字（節氣名、新月、逆行起訖…）
//   timelineEvents(a, b)   時間軸上的分隔線
//   year(y)                年度卡：流年／今年的慢行星，加 12 段
//   tag(date)              紀錄頁日期下的一行
import { kvGet, kvSet } from './db.js';
import { ymd } from './util.js';
import * as B from './bazi.js';
import * as S from './astro.js';

const LENS_KEY = 'tarot-lens';
export const LENSES = [['none', '不顯示'], ['bazi', '八字'], ['astro', '星座']];
export const getLens = () => localStorage.getItem(LENS_KEY) || 'none';
export const setLens = (id) => localStorage.setItem(LENS_KEY, id);

export const getBirth = () => kvGet('birthProfile');
const HOUSE_KEY = 'tarot-house-system';
export const getHouseSystem = () => localStorage.getItem(HOUSE_KEY) || 'placidus';
export const setHouseSystem = (id) => { localStorage.setItem(HOUSE_KEY, id); resetSystems(); };
export const setBirth = (b) => kvSet('birthProfile', b);

const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
const lastDay = (end) => new Date(end.getTime() - 86400000);
const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n);
export { signed, md };

const textCache = {};
async function texts(name) {
  if (!textCache[name]) textCache[name] = (await fetch(`data/${name}.json`)).json();
  return textCache[name];
}

const systems = {};
let birthCache;
/** 載入某個運勢層（曆法庫、句子、命盤）。'none' 回傳 null。 */
export async function loadSystem(id, { fresh = false } = {}) {
  if (id === 'none' || !id) return null;
  if (fresh) { delete systems.bazi; delete systems.astro; birthCache = undefined; }
  if (!systems[id]) systems[id] = (id === 'bazi' ? makeBazi() : makeAstro()).catch((e) => { delete systems[id]; throw e; });
  return systems[id];
}
export function resetSystems() { delete systems.bazi; delete systems.astro; birthCache = undefined; }
async function birth() {
  if (birthCache === undefined) birthCache = (await getBirth()) || null;
  return birthCache;
}

// ---------- 八字 ----------
async function makeBazi() {
  const [lib, t, b] = await Promise.all([B.loadLunar(), texts('bazi-texts'), birth()]);
  const chart = b?.date ? B.natalChart(lib, b) : null;
  const yearCache = new Map();
  const months = (y) => { if (!yearCache.has(y)) yearCache.set(y, B.monthsOfYear(lib, y)); return yearCache.get(y); };
  const wrap = (m) => {
    const s = chart ? B.scorePillar(chart, m.gz) : null;
    return { id: 'bazi:' + ymd(m.start), start: m.start, end: m.end, title: `${m.gz}月`, short: m.gz, range: `${md(m.start)}–${md(lastDay(m.end))}`, sub: `${m.yearGz}年・${m.jie}起`, level: s?.level, score: s?.score, raw: m, s };
  };
  const periodsInMonth = (y, mo) => {
    const from = new Date(y, mo, 1), to = new Date(y, mo + 1, 1);
    return [...months(y - 1), ...months(y)].filter((x) => x.start < to && x.end > from).map(wrap);
  };
  const periodAt = (date) => {
    const y = B.baziYearOf(lib, date);
    const m = months(y).find((x) => date >= x.start && date < x.end);
    return m ? wrap(m) : null;
  };
  function paras(s) {
    const out = [];
    const stem = t.tenGods[s.stemGod];
    out.push(`天干是${s.stemGod}（${stem.hint}）：${stem.theme}${s.items[0].judge === 'fav' ? stem.fav : s.items[0].judge === 'unfav' ? stem.unfav : ''}`);
    const br = t.tenGods[s.branchGod];
    out.push(`地支本氣是${s.branchGod}（${br.hint}）${s.items[1].judge === 'fav' ? '，屬於喜用，這段時間的背景條件比較有助力。' : s.items[1].judge === 'unfav' ? '，屬於忌神，這段時間的背景條件比較耗力。' : '。'}`);
    for (const it of s.items) {
      if (it.kind === 'chong') out.push(t.chong[it.pos]);
      if (it.kind === 'he') out.push(t.he[it.pos]);
    }
    return out;
  }
  const judgeName = { fav: '喜', unfav: '忌', mid: '中和' };
  const items = (s) => s.items.map((it) => ({ label: it.label + (it.judge ? `（${judgeName[it.judge]}）` : ''), pts: it.pts }));
  return {
    id: 'bazi', name: '八字', hasChart: !!chart, chart,
    periodsInMonth, periodAt,
    detail(p) {
      const head = `${p.raw.yearGz}年・${md(p.start)} ${p.raw.jie} 起，到 ${md(p.end)} 前`;
      if (!p.s) return { title: p.title, sub: head, paras: [`流月干支 ${p.raw.gz}。設定生日後會顯示參考等級和解讀。`], items: [], events: [] };
      return { title: p.title, sub: head, level: p.s.level, score: p.s.score, paras: paras(p.s), items: items(p.s), events: [] };
    },
    dayMarks(y, mo) {
      const marks = new Map();
      for (const p of periodsInMonth(y, mo)) if (p.start.getMonth() === mo && p.start.getFullYear() === y) marks.set(ymd(p.start), { text: p.raw.jie, cls: 'jie' });
      return marks;
    },
    timelineEvents(from, to) {
      const out = [];
      for (let y = from.getFullYear() - 1; y <= to.getFullYear(); y++) {
        for (const m of months(y)) if (m.start >= from && m.start < to) {
          const p = wrap(m);
          out.push({ date: m.start, label: `${md(m.start)} ${m.jie}・進入${p.title}${p.level ? `（${p.level.name}）` : ''}`, period: p });
        }
      }
      return out;
    },
    year(y) {
      const ms = months(y).map(wrap);
      const yearGz = ms[0].raw.yearGz;
      const ys = chart ? B.scorePillar(chart, yearGz) : null;
      return {
        title: `${y} ${yearGz}年`, sub: `${md(ms[0].start)} 立春起，到隔年 ${md(ms[11].end)} 前`,
        level: ys?.level, score: ys?.score,
        paras: ys ? [`流年 ${yearGz}：` + paras(ys).join('')] : [`流年 ${yearGz}。設定生日後會顯示參考等級。`],
        items: ys ? items(ys) : [], periods: ms, barLabel: (p) => String(p.start.getMonth() + 1),
      };
    },
    tag(date) {
      const p = periodAt(date);
      return p ? { text: `${p.raw.yearGz}年・${p.title}${p.level ? `・${p.level.name}` : ''}`, period: p } : null;
    },
    rules: [
      '干支：lunar-javascript 排盤，以節氣換月、立春換年。出生時間照當地鐘錶時間，沒有換算真太陽時，也沒有處理夏令時間。',
      '身強身弱：數天干和地支藏干裡生扶日主的比例，月支加倍；55% 以上身強、45% 以下身弱，中間算中和。沒有考慮調候、從格、合化。',
      '喜忌：身強喜食傷、財、官殺，忌比劫、印；身弱反過來；中和不分喜忌。',
      '流月天干的十神：喜 +2、忌 −2。流月地支本氣的十神：喜 +1、忌 −1。',
      '地支相沖：沖日支 −2，沖年支、月支、時支各 −1。地支六合：合日支 +1，合其他柱各 +0.5。流年用同一套規則。',
    ],
  };
}

// ---------- 星座 ----------
async function makeAstro() {
  const [A, t, b] = await Promise.all([S.loadAstronomy(), texts('astro-texts'), birth()]);
  const natal = b?.date ? S.natalAstro(A, b, { houseSystem: getHouseSystem() }) : null;
  const monthCache = new Map();
  const eventCache = new Map();
  const events = (y, mo) => {
    const k = `${y}-${mo}`;
    if (!eventCache.has(k)) eventCache.set(k, S.skyEvents(A, new Date(y, mo, 1), new Date(y, mo + 1, 1)));
    return eventCache.get(k);
  };
  const period = (y, mo) => {
    const k = `${y}-${mo}`;
    if (!monthCache.has(k)) {
      const start = new Date(y, mo, 1), end = new Date(y, mo + 1, 1);
      const s = natal ? S.monthScore(A, natal, y, mo) : null;
      const a = S.skyAt(A, new Date(y, mo, 1)).sun, z = S.skyAt(A, new Date(y, mo + 1, 0)).sun;
      monthCache.set(k, { id: `astro:${y}-${mo + 1}`, start, end, title: `${mo + 1} 月行運`, short: `${mo + 1}月`, range: `${mo + 1}/1–${mo + 1}/${end.getDate() === 1 ? new Date(y, mo + 1, 0).getDate() : ''}`, sub: a === z ? `太陽在${a}` : `太陽 ${a}→${z}`, level: s?.level, score: s?.score, s, y, mo });
    }
    return monthCache.get(k);
  };
  const hitText = (h) => {
    const when = h.slow ? '整個月' : `${md(h.date)}`;
    return `${when} ${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}（${t.points[h.point]}）：${t.planets[h.body][h.nature]}`;
  };
  const hitLabel = (h) => `${h.slow ? '' : md(h.date) + ' '}${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}`;
  const retroParas = (evs, y, mo) => {
    // 這個月有逆行中的行星（包括月初就在逆行的）
    const out = [];
    for (const body of ['Mercury', 'Venus', 'Mars']) {
      const inMonth = evs.some((e) => e.body === body) || S.skyAt(A, new Date(y, mo, 1)).retro.includes(body);
      if (inMonth) out.push(t.retro[body]);
    }
    return out;
  };
  return {
    id: 'astro', name: '星座', hasChart: !!natal, chart: natal, texts: t,
    periodsInMonth: (y, mo) => [period(y, mo)],
    periodAt: (date) => period(date.getFullYear(), date.getMonth()),
    detail(p) {
      const evs = events(p.y, p.mo);
      const ev = evs.map((e) => `${md(e.date)} ${e.label}`);
      const base = { title: p.title, sub: p.sub, events: ev };
      if (!p.s) return { ...base, paras: ['設定生日後，會比對這個月行星跟你出生時行星的角度，給參考等級和解讀。', ...retroParas(evs, p.y, p.mo)], items: [] };
      const top = p.s.items.slice(0, 5).map(hitText);
      if (!top.length) top.push('這個月行運行星跟你的本命點沒有形成主要相位，分數持平。');
      return { ...base, level: p.s.level, score: p.s.score, paras: [...top, ...retroParas(evs, p.y, p.mo)], items: p.s.items.map((h) => ({ label: hitLabel(h), pts: h.pts })) };
    },
    dayMarks(y, mo) {
      const marks = new Map();
      for (const e of events(y, mo)) {
        const k = ymd(e.date);
        const prev = marks.get(k);
        marks.set(k, { text: prev ? prev.text + '・' + e.short : e.short, cls: e.kind });
      }
      return marks;
    },
    timelineEvents(from, to) {
      const out = [];
      for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
        for (const e of events(d.getFullYear(), d.getMonth())) {
          if (e.date < from || e.date >= to || e.kind === 'new' || e.kind === 'full') continue;
          out.push({ date: e.date, label: `${md(e.date)} ${e.label}`, period: period(e.date.getFullYear(), e.date.getMonth()) });
        }
      }
      return out;
    },
    year(y) {
      const ps = [...Array(12)].map((_, i) => period(y, i));
      const ys = natal ? S.yearScore(A, natal, y) : null;
      const paras = S.slowPlanetsOfYear(A, natal, y).map((sp) => {
        const where = sp.signs.join('→');
        const house = sp.houses.length ? `，落在你的第 ${sp.houses.join('、')} 宮（${sp.houses.map((hh) => t.houses[hh]).join('；')}）` : '';
        return `${S.ZH[sp.body]}今年在${where}${house}。${t.slow[sp.body]}。`;
      });
      if (ys) paras.push(...ys.items.slice(0, 4).map((h) => `${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}（${t.points[h.point]}）：${t.planets[h.body][h.nature]}`));
      else paras.push('設定生日後會顯示今年慢行星對你的參考等級。');
      return { title: `${y} 年`, sub: '以西曆月份計算', level: ys?.level, score: ys?.score, paras, items: ys ? ys.items.map((h) => ({ label: `${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}`, pts: h.pts })) : [], periods: ps, barLabel: (p) => String(p.mo + 1) };
    },
    tag(date) {
      const sky = S.skyAt(A, date);
      const p = period(date.getFullYear(), date.getMonth());
      return { text: `太陽在${sky.sun}${sky.retro.map((r) => `・${S.ZH[r]}逆行中`).join('')}${p.level ? `・${p.level.name}` : ''}`, period: p };
    },
    rules: [
      '行星位置：astronomy-engine 計算地心黃經（回歸黃道）。出生時間依出生地的標準時區換算，沒有處理夏令時間。',
      '宮位：預設普拉西度制（Placidus），可在運勢分頁改成整宮制。出生地緯度太高、普拉西度制算不出宮頭時，自動改用整宮制。',
      '本命點：太陽、水星、金星、火星；有出生時間加月亮；有時間和地點再加上升、天頂。',
      '快行星（太陽、水星、金星 ×0.5，火星 ×1）：當月剛好形成相位才算。慢行星（木星、土星 ×2，天王星、海王星、冥王星 ×1.5）：當月進到 2 度內就算。',
      '三分、六合加分；四分、對沖扣分；合相看行星：金星、木星加分，火星、土星、天王星、冥王星扣分，太陽、水星、海王星不加減。',
      '年度只看慢行星。等級門檻跟八字一樣。',
    ],
  };
}

export const LEVEL_TABLE = B.LEVELS;
