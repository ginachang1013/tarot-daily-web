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
import * as Z from './ziwei.js';

const LENS_KEY = 'tarot-lens';
export const LENSES = [['none', '不顯示'], ['bazi', '八字'], ['astro', '星座'], ['ziwei', '紫微']];
export const getLens = () => localStorage.getItem(LENS_KEY) || 'none';
export const setLens = (id) => localStorage.setItem(LENS_KEY, id);

export const getBirth = () => kvGet('birthProfile');
const HOUSE_KEY = 'tarot-house-system';
export const getHouseSystem = () => localStorage.getItem(HOUSE_KEY) || 'placidus';
export const setHouseSystem = (id) => { localStorage.setItem(HOUSE_KEY, id); resetSystems(); };
export const setBirth = (b) => kvSet('birthProfile', b);

const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
const lastDay = (end) => new Date(end.getTime() - 86400000);
const signed = (n) => (n > 0.04 ? '+' : n < -0.04 ? '−' : '±') + Math.round(Math.abs(n) * 10) / 10;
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
  if (fresh) resetSystems();
  if (!systems[id]) systems[id] = ({ bazi: makeBazi, astro: makeAstro, ziwei: makeZiwei })[id]().catch((e) => { delete systems[id]; throw e; });
  return systems[id];
}
export function resetSystems() { delete systems.bazi; delete systems.astro; delete systems.ziwei; birthCache = undefined; }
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
  // 計分校正：先扣掉這張命盤遇到 60 甲子的平均，流月再加上半個流年分數（流月在流年的底色上起伏）
  const base = chart ? B.baseline(chart) : 0;
  const r1 = (n) => Math.round(n * 10) / 10;
  const finish = (s, extra) => {
    const items = [...s.items, ...extra.filter((x) => Math.abs(x.pts) >= 0.05)];
    const score = r1(items.reduce((a, i) => a + i.pts, 0));
    return { ...s, items, score, level: B.levelOf(score) };
  };
  const yearCacheS = new Map();
  const yearScore = (gz) => {
    if (!yearCacheS.has(gz)) yearCacheS.set(gz, finish(B.scorePillar(chart, gz), [{ kind: 'base', label: '個人平均校正', pts: r1(-base) }]));
    return yearCacheS.get(gz);
  };
  const monthScore = (m) => finish(B.scorePillar(chart, m.gz), [
    { kind: 'base', label: '個人平均校正', pts: r1(-base) },
    { kind: 'year', label: `流年底色（${m.yearGz}年分數的一半）`, pts: r1(yearScore(m.yearGz).score / 2) },
  ]);
  const wrap = (m) => {
    const s = chart ? monthScore(m) : null;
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
  const TAG = { fav: '喜用', unfav: '忌神', mid: '不算喜忌' };
  const ZPOS = { year: '年支', month: '月支', day: '日支', time: '時支' };
  const GPOS = { year: '年干', month: '月干', day: '日主', time: '時干' };
  const after = (x) => x.slice(x.indexOf('：') + 1);
  /** 一組干支（流年或流月）的解讀。kind = '流年' | '流月' */
  function paras(s, kind, { yearGz, y } = {}) {
    const out = [];
    const main = B.HIDE[s.zhi][0];
    const j0 = B.judgeOf(chart, s.stemGod), j1 = B.judgeOf(chart, s.branchGod);
    const g0 = B.GROUP[s.stemGod], g1 = B.GROUP[s.branchGod];
    const tag = (j) => (j === 'mid' ? '' : `（${TAG[j]}）`);
    out.push(`${s.gz}${kind === '流年' ? '年' : '月'}：天干${s.gan}是${s.stemGod}${tag(j0)}，地支${s.zhi}的本氣${main}是${s.branchGod}${tag(j1)}。`);
    const oc = (g, j) => t.outcome[g][j] || '';
    out.push(t.come[g0]); // 對你好不好，下面的工作、錢、人際已經分開寫
    if (g1 !== g0) out.push(`地支的${s.branchGod}：${t.come[g1]}${oc(g1, j1)}`);
    if (kind === '流年') {
      out.push(`對你來說：${B.whyText(chart, g0, t)}`);
      out.push(...B.gejuFlowText(chart, s.gz, t.gejuFlow, '今年'));
      out.push(j0 === j1 ? `今年的底色：上下半年都${t.half[j0]}。` : `今年的底色：上半年看天干${s.stemGod}，${t.half[j0]}；下半年看地支${s.branchGod}，${t.half[j1]}。`);
    }
    const a = t.areas[s.stemGod][j0];
    for (const k of ['工作', '錢', '人際']) out.push(`${k}：${a[k]}`);
    for (const r of B.relations(chart, s.gz)) {
      if (r.kind === 'fuyin') out.push(`${kind}${t.fuyin[r.pos]}`);
      if (r.kind === 'chong') out.push(`${s.zhi}沖你的${ZPOS[r.pos]}${r.p.zhi}：${t.chongPos[r.pos]}`);
      if (r.kind === 'he') out.push(`${s.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}六合：${t.hePos[r.pos]}`);
      if (r.kind === 'ganhe') out.push(`${s.gan}合你的${GPOS[r.pos]}${r.p.gan}：${after(t.ganHe[r.pos])}`);
      if (r.kind === 'xing') out.push(`${s.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}${r.name === '自刑' ? '自刑' : `相刑（${r.name}）`}：${t.xingPos[r.pos]}`);
      if (r.kind === 'hai') out.push(`${s.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}相害：${t.haiPos[r.pos]}`);
      if (r.kind === 'sanhe' || r.kind === 'banhe') {
        const j = B.judgeOf(chart, r.group === '比劫' ? '比肩' : ({ 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[r.group]);
        out.push(`${s.zhi}和你命盤的${r.ps.map((p) => p.zhi).join('、')}${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}：${r.el}對你是${r.group}${tag(j)}，${t.heEffect[j].replace('{g}', r.group)}`);
      }
    }
    for (const star of B.shenshaOf(chart, s.zhi)) out.push(`${kind === '流年' ? '今年' : '這個月'}地支${s.zhi}${t.starFlow[star]}`);
    if (kind === '流月' && yearGz) {
      const rel = B.zhiRel(s.zhi, yearGz[1]);
      if (rel) out.push(t.taisui[rel]);
      const yg = B.GROUP[B.tenGod(chart.dm, yearGz[0])];
      if (yg === g0) out.push(t.taisui.same.replaceAll('{g}', g0));
    }
    return out;
  }
  /** 開頭的總結：等級＋有利和要留意的兩三件事＋建議 */
  function summary(s, kind, { yearGz, y, ms } = {}) {
    const S2 = t.sum;
    const pos = [], neg = [];
    const j0 = B.judgeOf(chart, s.stemGod), j1 = B.judgeOf(chart, s.branchGod);
    const g0 = B.GROUP[s.stemGod], g1 = B.GROUP[s.branchGod];
    const put = (j, txt) => (j === 'fav' ? pos : j === 'unfav' ? neg : null)?.push(txt);
    if (g0 === g1 && j0 === j1) put(j0, `${S2.group[g0]}（天干地支都是${g0}，${j0 === 'fav' ? '喜用' : '忌神'}）`);
    else { put(j0, `${S2.group[g0]}（天干${s.stemGod}，${j0 === 'fav' ? '喜用' : '忌神'}）`); put(j1, `${S2.group[g1]}（地支${s.branchGod}，${j1 === 'fav' ? '喜用' : '忌神'}）`); }
    for (const r of B.relations(chart, s.gz)) {
      if (r.kind === 'chong') neg.push(`${S2.pos[r.pos]}（${s.zhi}沖${ZPOS[r.pos]}）`);
      if (r.kind === 'he') pos.push(`${S2.pos[r.pos]}（${s.zhi}合${ZPOS[r.pos]}）`);
      if (r.kind === 'fuyin') neg.push(`舊事重來（伏吟${ZPOS[r.pos].replace('支', '柱')}）`);
      if (r.kind === 'xing' || r.kind === 'hai') neg.push(`${S2.pos[r.pos]}（${s.zhi}${r.kind === 'xing' ? '刑' : '害'}${ZPOS[r.pos]}）`);
      if (r.kind === 'sanhe' || r.kind === 'banhe') {
        const j = chart.fav.includes(r.group) ? 'fav' : chart.unfav.includes(r.group) ? 'unfav' : 'mid';
        put(j, `${S2.group[r.group]}（${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}，${j === 'fav' ? '喜用' : '忌神'}）`);
      }
    }
    for (const star of B.shenshaOf(chart, s.zhi)) if (S2.star[star]) pos.push(S2.star[star]);
    if (kind === '流月' && yearGz && B.zhiRel(s.zhi, yearGz[1]) === 'chong') neg.push('今年在推的事（沖太歲）');
    let tail = '';
    if (kind === '流年' && y) {
      const dy = B.dayunAt(chart, y);
      if (dy) {
        const god = y - dy.startYear < 5 ? dy.stemGod : dy.branchGod;
        const dj = B.judgeOf(chart, god);
        const half = y - dy.startYear < 5 ? '前五年' : '後五年';
        tail = dj === 'mid' ? `這一年在${dy.gz}大運的${half}，偏重${god}，大運本身不算喜忌。` : `這一年在${dy.gz}大運的${half}，偏重${god}（${dj === 'fav' ? '喜用' : '忌神'}），大運這幾年${dj === 'fav' ? '是助力' : '偏辛苦'}。`;
      }
    }
    const head = `${kind === '流年' ? '今年' : '這個月'}整體${s.level.name}。`;
    const body = (pos.length ? `比較順的是${pos.slice(0, 2).join('、')}` : '') + (pos.length && neg.length ? '；' : '') + (neg.length ? `要留意的是${neg.slice(0, 2).join('、')}` : '') + (pos.length || neg.length ? '。' : '沒有特別強的助力或阻力。');
    let advice = S2.advice[s.level.name];
    // 年和月方向相反時說明落差，建議跟著改
    const dir = (lv) => (lv.dots >= 4 ? 1 : lv.dots <= 2 ? -1 : 0);
    if (kind === '流年' && ms) {
      const up = ms.filter((p) => dir(p.level) > 0).length, down = ms.filter((p) => dir(p.level) < 0).length;
      const g = dir(s.level) > 0 && down > up ? 'goodYear' : dir(s.level) < 0 && up > down ? 'badYear' : null;
      if (g) { tail += S2.gap[g].text; advice = S2.gap[g].advice; }
    }
    if (kind === '流月' && yearGz) {
      const yl = yearScore(yearGz).level;
      if (dir(yl) * dir(s.level) < 0) tail += S2.gap[dir(s.level) < 0 ? 'downMonth' : 'upMonth'].replace('{y}', yl.name);
    }
    return head + body + tail + advice;
  }
  /** 今年比較順、比較費力的月份（用節氣月開始的西曆月份標示） */
  const monthSpread = (ms) => {
    const name = (p) => `${p.start.getMonth() + 1}`;
    const good = ms.filter((p) => p.score >= 1).map(name), bad = ms.filter((p) => p.score <= -2).map(name);
    const out = [];
    if (good.length) out.push(`比較順的是 ${good.join('、')} 月`);
    if (bad.length) out.push(`比較費力的是 ${bad.join('、')} 月`);
    if (!out.length) return ['各月在這個底色上起伏不大，沒有特別順或特別費力的月份。'];
    return [`各月會在這個底色上起伏：${out.join('；')}。月份以節氣換月，大約從那個月的 4 到 8 號開始，點下面的長條可以看各月。`];
  };
  /** 今年太歲：哪個月沖太歲、哪個月合太歲 */
  const taisuiLine = (yearGz, ms) => {
    const c = ms.find((p) => B.zhiRel(p.raw.gz[1], yearGz[1]) === 'chong'), he = ms.find((p) => B.zhiRel(p.raw.gz[1], yearGz[1]) === 'he');
    return `今年的太歲是${yearGz[1]}。${c ? `${c.raw.gz}月（${c.range}）地支沖太歲，今年在推的事那個月容易被打亂，計畫要有備案` : ''}${he ? `；${he.raw.gz}月（${he.range}）六合太歲，比較好推進` : ''}。`;
  };
  const judgeName = { fav: '喜', unfav: '忌', mid: '中和' };
  const items = (s) => s.items.map((it) => ({ label: it.label + (it.judge ? `（${judgeName[it.judge]}）` : ''), pts: it.pts }));
  return {
    id: 'bazi', name: '八字', hasChart: !!chart, chart, texts: t,
    periodsInMonth, periodAt,
    detail(p) {
      const head = `${p.raw.yearGz}年・${md(p.start)} ${p.raw.jie} 起，到 ${md(p.end)} 前`;
      if (!p.s) return { title: p.title, sub: head, paras: [`流月干支 ${p.raw.gz}。設定生日後會顯示參考等級和解讀。`], items: [], events: [] };
      return { title: p.title, sub: head, note: t.monthNote, level: p.s.level, score: p.s.score, summary: summary(p.s, '流月', { yearGz: p.raw.yearGz }), paras: paras(p.s, '流月', { yearGz: p.raw.yearGz }), items: items(p.s), events: [] };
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
    /** 一生的大運：每一步的起訖、十神和喜忌 */
    decades() {
      if (!chart?.dayun) return null;
      const yNow = new Date().getFullYear();
      return chart.dayun.list.map((d, k) => {
        const j0 = B.judgeOf(chart, d.stemGod), j1 = B.judgeOf(chart, d.branchGod);
        return { k, title: `${d.gz}大運`, gz: d.gz, years: `${d.startYear}–${d.endYear}`, ages: `虛歲 ${d.startAge}–${d.endAge}`, startYear: d.startYear, endYear: d.endYear,
          tag: `天干${d.stemGod}${j0 === 'mid' ? '' : `（${TAG[j0]}）`}・地支${d.branchGod}${j1 === 'mid' ? '' : `（${TAG[j1]}）`}`, current: yNow >= d.startYear && yNow <= d.endYear };
      });
    },
    /** 一步大運的完整解讀 */
    decade(k) {
      const d = chart.dayun.list[k];
      const g0 = B.GROUP[d.stemGod], g1 = B.GROUP[d.branchGod];
      const j0 = B.judgeOf(chart, d.stemGod), j1 = B.judgeOf(chart, d.branchGod);
      const mid = (d.startAge + d.endAge) / 2;
      const stage = mid <= 18 ? 'young' : mid <= 38 ? 'early' : mid <= 58 ? 'mid' : 'late';
      const tg = (j) => (j === 'mid' ? '' : `（${TAG[j]}）`);
      const fill = (x, o) => Object.entries(o).reduce((a, [k2, v]) => a.replaceAll(`{${k2}}`, v), x);
      const paras = [];
      paras.push(`${t.dyTheme[g0][g1]}${t.dyStage[stage].replace(/^這一步落在/, `虛歲 ${d.startAge}–${d.endAge} 歲正是`)}`);
      paras.push(`前五年（${d.startYear}–${d.startYear + 4}）看天干${d.gan}，是${d.stemGod}${tg(j0)}：${t.dyGroup[g0][stage]}${fill(t.dyJudge.front[j0], { g: g0 })}`);
      if (g1 === g0) paras.push(fill(t.dySame, { zhi: d.zhi, bg: d.branchGod, g: g0 }) + (j1 !== j0 ? fill(t.dyJudge.back[j1], { g: d.branchGod }) : ''));
      else paras.push(`後五年（${d.startYear + 5}–${d.endYear}）看地支${d.zhi}，本氣${B.HIDE[d.zhi][0]}是${d.branchGod}${tg(j1)}：${t.dyGroup[g1][stage]}${fill(t.dyJudge.back[j1], { g: g1 })}`);
      const Y = t.dyYoung, yg = stage === 'young';
      const yl = (kind, pos) => Y.rel[kind].replace('{area}', Y.area[pos]);
      for (const r of B.relations(chart, d.gz)) {
        if (r.kind === 'fuyin') paras.push(`這步大運${t.fuyin[r.pos].replace(/：/, '，這十年')}`);
        if (r.kind === 'chong') paras.push(`大運地支${d.zhi}沖你的${ZPOS[r.pos]}${r.p.zhi}：${yg ? yl('chong', r.pos) : t.chongPos[r.pos]}`);
        if (r.kind === 'he') paras.push(`大運地支${d.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}六合：${yg ? yl('he', r.pos) : t.hePos[r.pos]}`);
        if (r.kind === 'ganhe') paras.push(`大運天干${d.gan}合你的${GPOS[r.pos]}${r.p.gan}：${yg ? yl('ganhe', r.pos) : after(t.ganHe[r.pos])}`);
        if (r.kind === 'xing') paras.push(`大運地支${d.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}${r.name === '自刑' ? '自刑' : `相刑（${r.name}）`}：${yg ? yl('xing', r.pos) : t.xingPos[r.pos]}`);
        if (r.kind === 'hai') paras.push(`大運地支${d.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}相害：${yg ? yl('hai', r.pos) : t.haiPos[r.pos]}`);
        if (r.kind === 'sanhe' || r.kind === 'banhe') {
          const j = B.judgeOf(chart, r.group === '比劫' ? '比肩' : ({ 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[r.group]);
          paras.push(`大運地支${d.zhi}和你命盤的${r.ps.map((p) => p.zhi).join('、')}${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}：${r.el}對你是${r.group}${tg(j)}，${t.heEffect[j].replace('{g}', r.group)}`);
        }
      }
      const kid = (x) => (yg ? x.replace('工作和方向上的事', '學業和方向上的事').replace('工作環境或方向', '學校環境或方向') : x);
      paras.push(...B.gejuFlowText(chart, d.gz, t.gejuFlow, '這十年').map(kid));
      for (const star of B.shenshaOf(chart, d.zhi)) paras.push(`這十年地支${d.zhi}${yg ? `是你的${star}：${Y.star[star]}` : t.starFlow[star]}`);
      const years = [];
      for (let y = d.startYear; y <= d.endYear; y++) { const gz = months(y)[0].yearGz; years.push({ y, gz, level: yearScore(gz).level }); }
      const rel = B.relations(chart, d.gz).filter((r) => r.kind === 'chong' && (r.pos === 'day' || r.pos === 'month'));
      const gf = B.gejuFlowText(chart, d.gz, t.gejuFlow, '這十年');
      const summary = `${d.gz}大運（${d.startYear}–${d.endYear}，虛歲 ${d.startAge}–${d.endAge}）：${t.dySum[`${j0}-${j1}`]}${rel.length ? `大運地支沖你的${rel.map((r) => ZPOS[r.pos]).join('和')}，${rel.some((r) => r.pos === 'day') ? '感情和自己的狀態' : '工作環境'}容易有變動。` : ''}${gf.some((x) => x.includes('怕見')) ? '格局在這十年會受到考驗。' : gf.some((x) => x.includes('相神')) ? '格局在這十年比較能發揮。' : ''}`;
      return { title: `${d.gz}大運`, sub: `${d.startYear}–${d.endYear}・虛歲 ${d.startAge}–${d.endAge}`, summary, paras, years };
    },
    year(y) {
      const ms = months(y).map(wrap);
      const yearGz = ms[0].raw.yearGz;
      const ys = chart ? yearScore(yearGz) : null;
      return {
        title: `${y} ${yearGz}年`, sub: `${md(ms[0].start)} 立春起，到隔年 ${md(ms[11].end)} 前`,
        level: ys?.level, score: ys?.score,
        summary: ys ? summary(ys, '流年', { y, ms }) : null,
        paras: ys ? [...paras(ys, '流年', { y }), ...monthSpread(ms), taisuiLine(yearGz, ms)] : [`流年 ${yearGz}。設定生日後會顯示參考等級。`],
        items: ys ? items(ys) : [], periods: ms, barLabel: (p) => String(p.start.getMonth() + 1),
      };
    },
    tag(date) {
      const p = periodAt(date);
      return p ? { text: `${p.raw.yearGz}年・${p.title}${p.level ? `・${p.level.name}` : ''}`, period: p } : null;
    },
    rules: [
      '干支：lunar-javascript 排盤，以節氣換月、立春換年。出生時間照當地鐘錶時間，沒有換算真太陽時，也沒有處理夏令時間。',
      '身強身弱：數天干和地支藏干裡生扶日主的比例，月支加倍；55% 以上身強、45% 以下身弱，中間算中和。',
      '喜忌的判斷順序：先看化格，再看從格，都不是才用身強身弱（扶抑），最後看調候。',
      '化格（依《子平真詮》《三命通會》的條件）：日干和月干或時干五合、只合一個；化出的五行是月令本氣；其他天干沒有剋它的；日干在地支藏干裡沒有同五行的根。喜化出的五行和生它的五行，忌剋它的五行。十神照日主列，方便對照。',
      '從格（依《滴天髓》從象）：幫身的字 15% 以下、日干沒有根、其他天干沒有比劫和印，就從命盤最旺的一組（食傷叫從兒、財叫從財、官殺叫從殺）；幫身的字 85% 以上、天干沒有官殺、官殺份量不到 0.3，叫從強，喜印比劫、忌財官殺。條件不完全符合就照身強身弱看。',
      '扶抑：身強喜食傷、財、官殺，忌比劫、印；身弱反過來；中和不分喜忌。',
      '調候（依《窮通寶鑑》）：生在子、丑月（大雪到立春前）要火，生在午、未月（芒種到立秋前）要水；命盤裡這個五行不到 1 份時調候優先，它所屬的十神算喜用。',
      '流月、流年天干的十神：喜 +2、忌 −2。地支本氣的十神：喜 +1、忌 −1。',
      '地支相沖：沖日支 −2，沖年支、月支、時支各 −1。地支六合：合日支 +1，合其他柱各 +0.5。流年用同一套規則。',
      '個人平均校正（我們自己加的，傳統八字沒有這一步）：先算你的命盤遇到全部 60 組干支的平均分數，每年、每月的分數都減掉這個平均。喜用和忌神的組數常常不一樣多（例如身弱喜兩組、忌三組），用個人平均當基準，等級說的就是「比你自己的平常好或差」。',
      '流月加流年底色（傳統看法）：流月是在流年的底色上起伏，所以流月分數再加上當年流年分數的一半。',
      '地支相刑、相害（寅巳申、丑戌未、子卯、辰午酉亥自刑；子未、丑午、寅巳、卯辰、申亥、酉戌相害）：刑害日支 −1，刑害其他柱各 −0.5；同時相沖的刑只算沖。',
      '三合、半合（申子辰水、亥卯未木、寅午戌火、巳酉丑金；半合要有子午卯酉）：合出的五行是喜用 +1（半合 +0.5），是忌神 −1（半合 −0.5）。',
      '神煞（依《三命通會》口訣）：天乙貴人、文昌看日干；桃花、驛馬、華蓋看年支和日支。神煞只寫進解讀，不加減分數。',
      '天干五合、伏吟、沖太歲、大運只寫進解讀，不加減分數。流年「上半年看天干、下半年看地支」，大運「前五年看天干、後五年看地支」是常見的簡化說法。',
      '大運：lunar-javascript 依性別順排或逆排，起運年齡用節氣距離換算。沒填性別就不排大運。',
      '每一步大運的解讀：天干看前五年、地支本氣看後五年，各自的十神對你是喜用、忌神或不算喜忌；再看大運干支跟本命四柱的沖、合、刑、害、三合、伏吟，對格局的影響，和大運地支帶的神煞。年齡分成青少年（中間歲數 18 以下）、成年早期（38 以下）、中年（58 以下）、晚年，寫法不同。大運不另外打分數，十年裡每一年的等級照流年規則算。',
      '格局（依《子平真詮》）：看月令（月支）藏干。本氣是比肩叫建祿格，是劫財時陽干叫月刃格、陰干叫月劫格；其他情況先看本氣有沒有透出在年、月、時干，透出就用本氣取格；本氣沒透而中氣或餘氣透出，用透出的那個取格；都沒透出，用本氣取格。有的流派不看透干、一律用本氣，網站採透干優先。',
      '成格、破格、救應（依《子平真詮》）：正官、財、正印、食神是順用的格，要有相神護著；七殺、傷官、月刃、偏印是逆用的格，要有東西制它。例如正官格怕傷官、怕官殺混雜，財格怕比劫奪財，印格怕財壞印，食神格怕偏印奪食，七殺格要食神制或印化，傷官格見官要有印護著。破格的條件出現時，如果命盤裡有能制住它的字（救應），算破而有救。建祿、月刃、月劫格本身不取用，看命盤透出的官、財、殺、食傷當用神。月令被沖算格局受損，月支另有六合、三合可以解。看的範圍是天干和地支本氣，不含月支本身。',
      '格局不改變喜忌和分數：喜忌照上面的化格、從格、扶抑、調候決定，格局只寫進解讀，說明你做事的路線，以及流年、大運遇到哪些十神時格局比較能發揮或容易受損。',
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
  const natureKey = (h) => (h.aspect === '合' ? 'conj' : h.nature);
  const h0 = (h) => ({ 合: 0, 對沖: 0, 四分: 1, 三分: 1, 六合: 2 })[h.aspect];
  const hitKey = (h) => `${h.body}|${h.point}|${h.aspect}`;
  const hitSentence = (h) => t.transit[h.body]?.[h.point]?.[natureKey(h)] || t.planets[h.body][h.nature];
  const hitLabel = (h) => `${h.slow ? '' : md(h.date) + ' '}${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}`;
  // 快行星：補上它當時走在你的第幾宮，同一組相位每次出現的背景才不一樣
  const whereNow = (h) => {
    if (h.slow || !natal?.cusps) return '';
    const hs = natal.house(S.lonOf(A, h.body, h.date));
    return `（${S.ZH[h.body]}走第 ${hs} 宮）`;
  };
  const hitText = (h) => `${hitLabel(h)}：${hitSentence(h)}${whereNow(h)}`;
  // 新月、滿月落在本命第幾宮
  /** 慢行星一年的行程：幾月幾日換到哪一座、哪一宮（逆行退回也寫），接著是各宮的意思 */
  const slowYearText = (sp) => {
    const name = S.ZH[sp.body];
    const sg = (i) => `${S.SIGNS[i]}座`;
    const at = (o) => `${sg(o.sign)}${o.house ? `、第 ${o.house} 宮` : ''}`;
    // 同一天換座又換宮的併成一句
    const days = [];
    for (const e of sp.events) {
      const last = days[days.length - 1];
      if (last && md(last.date) === md(e.date) && last.back === e.back) last.items.push(e);
      else days.push({ date: e.date, back: e.back, items: [e] });
    }
    const been = new Set([`sign${sp.start.sign}`, `house${sp.start.house}`]);
    const moves = days.map((d) => {
      const what = d.items.map((e) => (e.kind === 'sign' ? sg(e.value) : `第 ${e.value} 宮`)).join('和');
      const again = d.items.every((e) => been.has(e.kind + e.value));
      d.items.forEach((e) => been.add(e.kind + e.value));
      return `${md(d.date)}${d.back ? '逆行退回' : again ? '再次進入' : '進入'}${what}`;
    });
    const route = moves.length ? `${name}年初在${at(sp.start)}，${moves.join('，')}。` : `${name}全年在${at(sp.start)}。`;
    if (!sp.hasHouses) return `${route}${t.slow[sp.body]}。`;
    // 各宮的意思：依第一次進入的順序，回到同一宮不重複
    const seen = [sp.start.house];
    for (const e of sp.events) if (e.kind === 'house' && !seen.includes(e.value)) seen.push(e.value);
    if (seen.length === 1) return `${route}${t.transitHouse[sp.body][seen[0]]}`;
    return `${route}${seen.map((h) => `在第 ${h} 宮的期間，${t.transitHouse[sp.body][h]}`).join('')}`;
  };
  /** 開頭的總結：把相位依碰到的本命點分成順和有壓力兩邊，各挑最重的兩個生活面向 */
  const areaSplit = (hits) => {
    const w = {};
    for (const h of hits) { if (!h.pts) continue; const k = h.point; w[k] = w[k] || { pos: 0, neg: 0, bodies: { pos: new Set(), neg: new Set() } }; const side = h.pts > 0 ? 'pos' : 'neg'; w[k][side] += Math.abs(h.pts); w[k].bodies[side].add(S.ZH[h.body]); }
    const pick = (side) => Object.entries(w).filter(([, v]) => v[side] > v[side === 'pos' ? 'neg' : 'pos']).sort((a, b) => b[1][side] - a[1][side]).slice(0, 2);
    const fmt = (arr, side) => arr.map(([k, v]) => `「${t.points[k]}」（${[...v.bodies[side]].slice(0, 2).join('、')}）`).join('和');
    const P = pick('pos'), N = pick('neg');
    return (P.length ? `比較順的是${fmt(P, 'pos')}` : '') + (P.length && N.length ? '；' : '') + (N.length ? `壓力在${fmt(N, 'neg')}` : '') + (P.length || N.length ? '。' : '');
  };
  const lunationParas = (evs) => {
    if (!natal?.cusps) return [];
    return evs.filter((e) => e.kind === 'new' || e.kind === 'full').map((e) => {
      const hs = natal.house(S.lonOf(A, 'Moon', e.date));
      return `${md(e.date)} ${e.kind === 'new' ? '新月' : '滿月'}在你的第 ${hs} 宮：${t.lunation[e.kind][hs]}`;
    });
  };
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
      const prevP = period(p.mo === 0 ? p.y - 1 : p.y, (p.mo + 11) % 12);
      const prevKeys = new Set((prevP.s?.items || []).filter((h) => h.slow).map(hitKey));
      // 快行星每個月會碰到很多點：先挑分數大、碰到太陽月亮上升天頂的，最多 5 組，再照日期排
      const POINT_RANK = { Sun: 0, Moon: 0, ASC: 1, MC: 1, Venus: 2, Mars: 2, Mercury: 3 };
      const allFast = p.s.items.filter((h) => !h.slow);
      const fast = [...allFast].sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts) || (h0(a) - h0(b)) || POINT_RANK[a.point] - POINT_RANK[b.point]).slice(0, 5).sort((a, b) => a.date - b.date);
      const moreFast = allFast.length - fast.length;
      const slowNew = p.s.items.filter((h) => h.slow && !prevKeys.has(hitKey(h)));
      const slowOld = p.s.items.filter((h) => h.slow && prevKeys.has(hitKey(h)));
      const shown = new Set();
      // 同一顆行星的宮位只在第一次出現時寫
      const out = [...fast.map((h) => { const w = shown.has(h.body + whereNow(h)) ? '' : whereNow(h); shown.add(h.body + whereNow(h)); return `${hitLabel(h)}：${hitSentence(h)}${w}`; }), ...slowNew.map((h) => `這個月開始，${hitLabel(h)}：${hitSentence(h)}`)];
      if (!out.length) out.push('這個月太陽、水星、金星、火星沒有跟你本命的行星形成相位，也沒有新的慢行星相位，比較平靜。');
      if (moreFast > 0) out.push(`另外還有 ${moreFast} 組比較小的快行星相位，列在計分明細。`);
      out.push(...lunationParas(evs));
      if (slowOld.length) out.push(`從前幾個月延續的背景：${slowOld.map(hitLabel).join('、')}。這幾組影響比較長，解讀在流年。`);
      out.push(...retroParas(evs, p.y, p.mo));
      const rs = ['Mercury', 'Venus', 'Mars'].filter((b) => evs.some((e) => e.body === b) || S.skyAt(A, new Date(p.y, p.mo, 1)).retro.includes(b)).map((b) => t.retroShort[b]);
      const byBody = new Map();
      for (const h of slowNew) { if (!byBody.has(h.body)) byBody.set(h.body, []); if (!byBody.get(h.body).includes(h.point)) byBody.get(h.body).push(h.point); }
      const sn = byBody.size ? `另外${[...byBody].slice(0, 2).map(([b, pts]) => `${S.ZH[b]}開始影響你的${pts.slice(0, 2).map((x) => `「${t.points[x]}」`).join('和')}`).join('，')}，會持續好幾個月。` : '';
      const summary = `這個月整體${p.s.level.name}。${areaSplit(p.s.items) || '沒有特別強的相位。'}${sn}${rs.length ? rs.join('；') + '。' : ''}${t.sumAdvice[p.s.level.name]}`;
      return { ...base, note: natal?.cusps ? t.monthNote : t.monthNote.replace(/，括號是[^。]*。/, '。'), level: p.s.level, score: p.s.score, summary, paras: out, items: p.s.items.map((h) => ({ label: hitLabel(h), pts: h.pts })) };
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
    /** 未來十年行運：慢行星過宮、跟本命的重要相位 */
    decade() {
      const y0 = new Date().getFullYear();
      const D = t.decade;
      const dec = S.slowDecade(A, natal, new Date(y0, 0, 1), new Date(y0 + 10, 0, 1));
      const ymd2 = (d) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
      const dom = (h) => `第 ${h} 宮（${t.houseDomain[h]}）`;
      const intro = [D.intro, D.retro];
      if (!natal.cusps) intro.push(D.noHouse); else if (!natal.hasTime) intro.push(D.noMoon);
      const planets = dec.planets.map((sp) => {
        const lines = [`${y0} 年初在${S.SIGNS[sp.start.sign]}座${sp.start.house ? `、${dom(sp.start.house)}` : ''}。`];
        const days = [];
        for (const e of sp.events) { const last = days[days.length - 1]; if (last && ymd2(last.date) === ymd2(e.date) && last.back === e.back) last.items.push(e); else days.push({ date: e.date, back: e.back, items: [e] }); }
        const seen = new Set([`sign${sp.start.sign}`, `house${sp.start.house}`]);
        for (const dd of days) {
          const what = dd.items.map((e) => (e.kind === 'sign' ? `${S.SIGNS[e.value]}座` : dom(e.value))).join('、');
          const again = !dd.back && dd.items.every((e) => seen.has(e.kind + e.value));
          dd.items.forEach((e) => seen.add(e.kind + e.value));
          lines.push(`${ymd2(dd.date)} ${dd.back ? '逆行退回' : again ? '再次進入' : '進入'}${what}${dd.back ? '，之後會再前進' : ''}。`);
        }
        if (!sp.events.length) lines.push(`這十年都在${S.SIGNS[sp.start.sign]}座${sp.start.house ? `、${dom(sp.start.house)}` : ''}，這個領域是長期的背景。`);
        return { body: sp.body, name: S.ZH[sp.body], intro: D.planet[sp.body], lines };
      });
      const years = [];
      for (const a of dec.aspects) {
        const y = a.passes[0].date.getFullYear();
        let yb = years.find((x) => x.y === y); if (!yb) { yb = { y, items: [] }; years.push(yb); }
        const dates = a.passes.map((p, i) => `${i && p.date.getFullYear() === a.passes[i - 1].date.getFullYear() ? `${p.date.getMonth() + 1}/${p.date.getDate()}` : ymd2(p.date)}${p.retro ? '（逆行）' : ''}`).join('、');
        const cls = { 0: 'conj', 60: 'soft', 120: 'soft', 90: 'sq', 180: 'opp' }[a.angle];
        const text = a.cycle ? D.cycle[`${a.body}-${a.angle}`] : `${D.asp[a.body][cls]}${D.pt[a.body === 'Jupiter' || cls === 'soft' ? 'easy' : 'hard'][a.point]}`;
        yb.items.push({ label: a.cycle ? `${S.ZH[a.body]}${a.aspect}本命${S.ZH[a.body]}` : `${S.ZH[a.body]}${a.aspect}本命${S.ZH[a.point]}`, dates, text, times: a.passes.length });
      }
      years.sort((a, b) => a.y - b.y);
      return { title: '未來十年行運', sub: `${y0}–${y0 + 9}`, intro, planets, years };
    },
    year(y) {
      const ps = [...Array(12)].map((_, i) => period(y, i));
      const ys = natal ? S.yearScore(A, natal, y) : null;
      const paras = S.slowPlanetsOfYear(A, natal, y, natal?.cusps ? ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'] : ['Jupiter', 'Saturn']).map(slowYearText);
      if (ys) paras.push(...ys.items.slice(0, 6).map(hitText));
      else paras.push('設定生日後會顯示今年慢行星對你的參考等級。');
      let ysum = null;
      if (ys) {
        const dir = (lv) => (!lv ? 0 : lv.dots >= 4 ? 1 : lv.dots <= 2 ? -1 : 0);
        const up = ps.filter((p) => dir(p.level) > 0).length, down = ps.filter((p) => dir(p.level) < 0).length;
        const g = dir(ys.level) > 0 && down > up ? 'goodYear' : dir(ys.level) < 0 && up > down ? 'badYear' : null;
        ysum = `今年整體${ys.level.name}。${areaSplit(ys.items) || '木星到冥王星這些慢行星，今年沒有跟你本命的行星形成相位，大環境比較平穩。'}${g ? t.sumGap[g].text : ''}${g ? t.sumGap[g].advice : t.sumAdvice[ys.level.name]}`;
      }
      return { title: `${y} 年`, sub: '以西曆月份計算', level: ys?.level, score: ys?.score, summary: ysum, paras, items: ys ? ys.items.map((h) => ({ label: hitLabel(h), pts: h.pts })) : [], periods: ps, barLabel: (p) => String(p.mo + 1) };
    },
    tag(date) {
      const sky = S.skyAt(A, date);
      const p = period(date.getFullYear(), date.getMonth());
      return { text: `太陽在${sky.sun}${sky.retro.map((r) => `・${S.ZH[r]}逆行中`).join('')}${p.level ? `・${p.level.name}` : ''}`, period: p };
    },
    rules: [
      '行星位置：astronomy-engine 計算地心黃經（回歸黃道）。出生時間依出生地的標準時區換算，沒有處理夏令時間。',
      '宮位：預設普拉西度制（Placidus），可在運勢分頁改成整宮制。出生地緯度太高、普拉西度制算不出宮頭時，自動改用整宮制。',
      '宮主星：用現代守護星（天蠍座看冥王星、水瓶座看天王星、雙魚座看海王星），只在有出生時間和地點、算得出宮位時顯示，只寫進本命解讀，不加減分數。',
      '本命點：太陽、水星、金星、火星；有出生時間加月亮；有時間和地點再加上升、天頂。',
      '快行星（太陽、水星、金星 ×0.5，火星 ×1）：當月剛好形成相位才算。慢行星（木星、土星 ×2，天王星、海王星、冥王星 ×1.5）：當月進到 2 度內就算。',
      '三分、六合加分；四分、對沖扣分；合相看行星：金星、木星加分，火星、土星、天王星、冥王星扣分，太陽、水星、海王星不加減。',
      '年度只看慢行星。等級門檻跟八字一樣。',
      '流年裡換星座、換宮的日期：每天取樣、再用二分法找出跨過界線的時刻，以手機的時區顯示。跟一般星曆比可能差幾分鐘到幾小時，剛好在午夜前後時日期會差一天。',
      '未來十年行運：木星、土星、天王星、海王星、冥王星，每兩天取樣、再用二分法找出換星座、換宮（含逆行退回）和相位精準的時刻。相位看本命點：木星看合、對沖；土星看合、四分、對沖；天王星、海王星、冥王星多看三分。另外列人生週期：木星回歸，土星回歸、四分和對沖自己，天王星四分和對沖自己，海王星、冥王星四分自己。同一組相位一年半內連續精準的幾次算同一組。不加減分數。',
    ],
  };
}

// ---------- 紫微 ----------

/** 紫微流運四化：同一宮的四化合成一句，避免同一個主題講兩三次 */
export function zwHuaParas(hs, layer, t, palaceName, areaOf, prefix = '') {
  const order = [];
  const by = new Map();
  for (const x of hs) { if (!by.has(x.idx)) { by.set(x.idx, []); order.push(x.idx); } by.get(x.idx).push(x); }
  const out = [];
  for (const idx of order) {
    const xs = by.get(idx), name = palaceName(idx);
    const palace = name.endsWith('宮') ? name : name + '宮';
    if (xs.length === 1) { const x = xs[0]; out.push(`${prefix}${x.star}化${x.hua}，落在你的${palace}：${t.hua[layer][x.hua][name]}`); continue; }
    const key = xs.map((x) => x.hua).join('');
    const mix = t.huaMix[key] || (key.includes('忌') ? t.huaMix['多忌'] : t.huaMix['祿權科']);
    const main = xs.find((x) => x.hua === '忌') || xs.find((x) => x.hua === '祿') || xs[0];
    out.push(t.huaMixLine.replace('{labels}', xs.map((x) => `${prefix}${x.star}化${x.hua}`).join('、')).replace('{palace}', palace).replace('{area}', areaOf(name)).replace('{mix}', mix) + t.hua[layer][main.hua][name]);
  }
  return out;
}

async function makeZiwei() {
  const [lib, t, nt, b] = await Promise.all([Z.loadLunar(), texts('ziwei-texts'), texts('natal-ziwei'), birth()]);
  const chart = b?.date && b.time ? Z.natalChart(lib, b) : null;
  const yearCache = new Map();
  const months = (ly) => { if (!yearCache.has(ly)) yearCache.set(ly, Z.monthsOfLunarYear(lib, ly)); return yearCache.get(ly); };
  const pname = (i) => chart.palaces[i].name;
  const bare = (i) => pname(i).replace(/宮$/, ''); // 給「{p}宮」這種句型用，避免出現「命宮宮」
  const pn = (name) => (name.endsWith('宮') ? name : name + '宮');
  const area = (name) => nt.palace[name].area;
  const huaAt = (gan) => Z.huaPlaces(chart, gan);
  const at = (d) => Z.horoscope(chart, lib, new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12));
  const mName = (m) => Z.MONTH_NAME[m.month];
  const badgeOf = (hs) => { const g = (k) => hs.find((x) => x.hua === k); return `祿 ${pname(g('祿').idx)}・忌 ${pname(g('忌').idx)}`; };
  const wrap = (m) => {
    const h = chart ? at(m.start) : null;
    const hua = h ? huaAt(h.monthly.gan) : null;
    const leapNote = m.fromLeap ? `從閏${Z.MONTH_NAME[m.fromLeap]}十六起` : m.leapPart ? `含閏${mName(m)}前半` : '';
    return {
      id: 'ziwei:' + ymd(m.start), start: m.start, end: m.end, title: `農曆${mName(m)}`, short: mName(m),
      range: `${md(m.start)}–${md(lastDay(m.end))}`, sub: `${m.yearGz}年・${md(m.start)}–${md(lastDay(m.end))}${leapNote ? `（${leapNote}）` : ''}`,
      raw: m, h, hua, badge: hua ? badgeOf(hua) : '',
    };
  };
  const periodsInMonth = (y, mo) => {
    const from = new Date(y, mo, 1), to = new Date(y, mo + 1, 1);
    return [...months(y - 1), ...months(y)].filter((x) => x.start < to && x.end > from).map(wrap);
  };
  const periodAt = (date) => {
    const ly = Z.lunarYearOf(lib, date);
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const m = months(ly).find((x) => d >= x.start && d < x.end);
    return m ? wrap(m) : null;
  };
  const chongLine = (x) => { const o = Z.opposite(x.idx); return t.chong.replace('{a}', bare(x.idx)).replace('{b}', bare(o)).replace('{area}的事', pname(o) === '命宮' ? '你自己的狀態和方向' : `${area(pname(o))}的事`); };
  const fillC = (s, idx) => s.replace('{p}', bare(idx)).replace('{area}', area(pname(idx)));
  const starsLine = (idx) => {
    const ms = Z.majorsOf(chart.palaces[idx]);
    const list = (arr) => arr.map((s) => `${s.name}（${nt.star[s.name].kw}）`).join('和');
    if (ms.length) return t.starsHere.replace('{stars}', list(ms));
    const o = Z.opposite(idx), om = Z.majorsOf(chart.palaces[o]);
    if (!om.length) return null;
    return t.starsEmpty.replace('{opp}', bare(o)).replace('{stars}', list(om));
  };
  const g = (hs, k) => hs.find((x) => x.hua === k);
  /** 順、責任、留意三組 */
  const sumParts = (hs, focus) => {
    const ji = g(hs, '忌');
    // 同一宮的吉化併在一起；跟化忌同宮的吉化併進化忌那一組
    const groups = new Map();
    for (const x of hs) { const k = x.hua === '忌' || x.idx !== ji.idx ? x.idx : ji.idx; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    const lab = (xs) => xs.map((x) => `${x.star}化${x.hua}`).join('、');
    const good = [], duty = [];
    let head = '';
    for (const [idx, xs] of groups) {
      const kind = idx === ji.idx ? 'ji' : xs.every((x) => x.hua === '權') ? 'duty' : 'good';
      if (idx === focus) { head = { ji: `這一塊本身也是要留意的地方（${lab(xs)}）`, duty: `這一塊本身也要扛起責任（${lab(xs)}）`, good: `這一塊本身也比較順（${lab(xs)}）` }[kind]; continue; }
      if (kind === 'ji') continue;
      (kind === 'duty' ? duty : good).push(`「${area(pname(idx))}」（${lab(xs)}）`);
    }
    const focusKind = groups.has(focus) ? (focus === ji.idx ? 'ji' : groups.get(focus).every((x) => x.hua === '權') ? 'duty' : 'good') : '';
    const rest = (good.length ? `比較順的${focusKind === 'good' ? '還有' : '是'}${good.join('和')}；` : '') + (duty.length ? `要扛起責任的${focusKind === 'duty' ? '還有' : '是'}${duty.join('和')}；` : '') + (focusKind === 'ji' ? '' : `要留意的是「${area(pname(ji.idx))}」（${lab(groups.get(ji.idx))}）。`);
    return { head: head ? `，${head}` : '', rest: rest.replace(/；$/, '。') };
  };

  const decLine = (h, ly) => {
    if (!h.decadal) return chart.gender ? '' : '';
    if (h.decadal.childhood) return t.childhood.replace('{ju}', chart.ju);
    const dj = g(huaAt(h.decadal.gan), '忌');
    const base = `這一年在 ${h.decadal.from}–${h.decadal.to} 歲的大限（大限命宮在本命${pn(pname(h.decadal.idx))}）`;
    return dj.idx === g(huaAt(h.yearly.gan), '忌').idx ? `${base}。` : `${base}，大限化忌在${pn(pname(dj.idx))}，${area(pname(dj.idx))}是這十年的功課。`;
  };
  function yearData(ly) {
    const ms = months(ly).map(wrap);
    const h = at(ms[0].start);
    const hs = huaAt(h.yearly.gan);
    const paras = [t.flowPalace.yearly[pname(h.yearly.idx)]];
    const sl = starsLine(h.yearly.idx); if (sl) paras.push(sl);
    paras.push(...zwHuaParas(hs, 'yearly', t, pname, area));
    paras.push(chongLine(g(hs, '忌')));
    const nj = g(huaAt(chart.lunar.yearGan), '忌'), nl = g(huaAt(chart.lunar.yearGan), '祿');
    const yj = g(hs, '忌'), yl = g(hs, '祿');
    if (yj.idx === nj.idx) paras.push(fillC(t.combo.yearDoubleJi, yj.idx));
    if (yl.idx === nj.idx) paras.push(fillC(t.combo.yearLuOnJi, yl.idx));
    if (yj.idx === nl.idx && yj.idx !== nj.idx) paras.push(fillC(t.combo.yearJiOnLu, yj.idx));
    if (h.decadal && !h.decadal.childhood) { const dj = g(huaAt(h.decadal.gan), '忌'); if (dj.idx === yj.idx) paras.push(fillC(t.combo.decJi, yj.idx)); }
    const sp = sumParts(hs, h.yearly.idx);
    const summary = `今年的流年命宮在本命${pn(pname(h.yearly.idx))}，重心在「${area(pname(h.yearly.idx))}」${sp.head}。${sp.rest}${decLine(h, ly)}${t.advice['忌'][pname(yj.idx)]}`;
    return { ms, h, hs, paras, summary };
  }
  const flowView = (idx, label, short, hs, decIdx) => ({ idx, label, short, hua: hs, decIdx });
  return {
    id: 'ziwei', name: '紫微', hasChart: !!chart, chart, texts: t, noScore: true,
    periodsInMonth, periodAt,
    detail(p) {
      const head = `${p.raw.yearGz}年・${md(p.start)} 起，到 ${md(p.end)} 前`;
      const note = p.raw.fromLeap ? `這一段從閏${Z.MONTH_NAME[p.raw.fromLeap]}十六開始：閏月以十五日為界，後半個月算${mName(p.raw)}。` : p.raw.leapPart ? `這一段包含閏${mName(p.raw)}的前十五天：閏月以十五日為界，前半個月仍算${mName(p.raw)}。` : null;
      if (!chart) return { title: p.title, sub: head, note, paras: [t.noTime], items: [], events: [] };
      const h = p.h, hs = p.hua;
      const paras = [t.flowPalace.monthly[pname(h.monthly.idx)]];
      paras.push(...zwHuaParas(hs, 'monthly', t, pname, area));
      paras.push(chongLine(g(hs, '忌')));
      const yhs = huaAt(h.yearly.gan);
      const mj = g(hs, '忌'), ml = g(hs, '祿'), yj = g(yhs, '忌'), yl = g(yhs, '祿');
      if (mj.idx === yj.idx) paras.push(fillC(t.combo.monthJiYearJi, mj.idx));
      if (ml.idx === yj.idx) paras.push(fillC(t.combo.monthLuYearJi, ml.idx));
      if (mj.idx === yl.idx) paras.push(fillC(t.combo.monthJiYearLu, mj.idx));
      const sp = sumParts(hs, h.monthly.idx);
      const summary = `這個月（${h.monthly.gz}月）的流月命宮在本命${pn(pname(h.monthly.idx))}，重心在「${area(pname(h.monthly.idx))}」${sp.head}。${sp.rest}這個月適合${t.advice['祿'][pname(ml.idx)].replace(/。$/, '')}。`;
      return { title: p.title, sub: head, note, summary, paras, items: [], events: [], view: flowView(h.monthly.idx, '月', '月', hs, h.decadal && !h.decadal.childhood ? h.decadal.idx : -1) };
    },
    dayMarks(y, mo) {
      const marks = new Map();
      const from = new Date(y, mo, 1), to = new Date(y, mo + 1, 1);
      for (const m of [...months(y - 1), ...months(y)]) {
        const add = (d, text) => { if (d >= from && d < to) marks.set(ymd(d), { text, cls: 'jie' }); };
        if (m.lunarStart && !m.fromLeap) add(m.lunarStart, mName(m));
        if (m.fromLeap) add(m.start, `${mName(m)}起`);
        if (m.leapPart) add(m.leapPart.start, `閏${Z.MONTH_NAME[m.month].replace('月', '')}`);
      }
      return marks;
    },
    timelineEvents(from, to) {
      const out = [];
      for (let y = from.getFullYear() - 1; y <= to.getFullYear(); y++) {
        for (const m of months(y)) if (m.start >= from && m.start < to) {
          const p = wrap(m);
          out.push({ date: m.start, label: `${md(m.start)} 進入${p.title}${p.badge ? `（${p.badge}）` : ''}`, period: p });
        }
      }
      return out;
    },
    /** 一生的大限 */
    decades() {
      if (!chart?.gender) return null;
      const y0 = chart.lunar.year;
      const h0 = at(new Date());
      return chart.palaces.filter((p) => p.decadal).sort((a, b) => a.decadal.from - b.decadal.from).slice(0, 10).map((p, k) => {
        const hs = huaAt(p.gan);
        return { k, idx: p.idx, title: `${pn(p.name)}大限`, gz: p.gan + p.zhi, years: `${y0 + p.decadal.from - 1}–${y0 + p.decadal.to - 1}`, ages: `${p.decadal.from}–${p.decadal.to} 歲`, startYear: y0 + p.decadal.from - 1, endYear: y0 + p.decadal.to - 1,
          tag: badgeOf(hs), current: !!(h0.decadal && !h0.decadal.childhood && h0.decadal.idx === p.idx) };
      });
    },
    decade(k) {
      const r = this.decades()[k];
      const p = chart.palaces[r.idx], hs = huaAt(p.gan);
      const paras = [t.flowPalace.decadal[p.name]];
      const sl = starsLine(r.idx); if (sl) paras.push(sl.replace('流年命宮', '大限命宮').replace('今年', '這十年'));
      // 大限十二宮：以大限命宮當命宮重排，本命某宮同時是大限的哪一宮
      const decName = (i) => pname((chart.soul + i - r.idx + 12) % 12);
      const NAMES = '命宮|兄弟|夫妻|子女|財帛|疾厄|遷移|交友|官祿|田宅|福德|父母';
      const tagDec = (x) => x.replace(new RegExp(`(你的|在|對面的|化忌的|化祿的)(${NAMES})宮?`, 'g'), (m0, pre, nm) => {
        const i = chart.palaces.findIndex((pp) => pp.name === nm || pp.name === nm + '宮'); const dn = decName(i);
        return dn === chart.palaces[i].name ? m0 : `${m0}（大限的${pn(dn)}）`;
      });
      paras.push(...zwHuaParas(hs, 'decadal', t, pname, area, '大限').map(tagDec));
      paras.push(tagDec(chongLine(g(hs, '忌'))));
      const nh = huaAt(chart.lunar.yearGan);
      const dj = g(hs, '忌'), dl = g(hs, '祿'), nj = g(nh, '忌'), nl = g(nh, '祿');
      if (dj.idx === nj.idx) paras.push(tagDec(fillC(t.combo.decDoubleJi, dj.idx)));
      if (dl.idx === nj.idx) paras.push(tagDec(fillC(t.combo.decLuOnJi, dl.idx)));
      if (dj.idx === nl.idx && dj.idx !== nj.idx) paras.push(tagDec(fillC(t.combo.decJiOnLu, dj.idx)));
      // 大限命宮的三方四正
      const sf = Z.sanfang(r.idx), GOOD = [], BAD = [];
      for (const i of sf) for (const st of chart.palaces[i].stars) { if (Z.GOOD.includes(st.name)) GOOD.push(st.name); if (Z.BAD.includes(st.name)) BAD.push(st.name); }
      const S3 = t.decSanfang;
      const hz = hs.filter((x) => sf.includes(x.idx));
      const parts = [GOOD.length ? `吉星${GOOD.join('、')}` : '', BAD.length ? `煞星${BAD.join('、')}` : '', hz.length ? `大限${hz.map((x) => `${x.star}化${x.hua}`).join('、')}` : ''].filter(Boolean);
      const v = GOOD.length + hz.filter((x) => x.hua !== '忌').length - BAD.length - hz.filter((x) => x.hua === '忌').length;
      paras.push(S3.intro.replace('{list}', sf.map((i) => pn(pname(i))).join('、')) + (parts.length ? S3.stars.replace('{list}', parts.join('，')) + S3.v[v >= 3 ? 'strong' : v >= 1 ? 'good' : v === 0 ? 'even' : 'hard'] : S3.none));
      const years = [];
      for (let y = r.startYear; y <= r.endYear; y++) {
        const h = at(new Date(y, 6, 1)), yh = huaAt(h.yearly.gan);
        years.push({ y, gz: h.yearly.gz, note: `流年命宮在${pn(pname(h.yearly.idx))}・忌 ${pname(g(yh, '忌').idx)}` });
      }
      const sp = sumParts(hs, r.idx);
      const summary = `這十年（${r.ages}，${r.years}）的大限命宮在本命${pn(p.name)}，重心在「${area(p.name)}」${sp.head}。${sp.rest}${t.advice['忌'][pname(dj.idx)].replace(/^今年/, '這十年')}`;
      return { title: r.title, sub: `${r.years}・${r.ages}・${p.gan}${p.zhi}`, summary, paras, years, view: flowView(r.idx, '限', '限', hs, r.idx) };
    },
    year(y) {
      const ms = months(y).map(wrap);
      const head = { title: `${y} ${ms[0].raw.yearGz}年`, sub: `農曆正月初一（${md(ms[0].start)}）起，到隔年正月初一（${md(ms[11].end)}）前`, periods: ms, barLabel: (p) => p.short };
      if (!chart) return { ...head, paras: [t.noTime], items: [] };
      const d = yearData(y);
      return { ...head, summary: d.summary, paras: d.paras, items: [], view: flowView(d.h.yearly.idx, '年', '年', d.hs, d.h.decadal && !d.h.decadal.childhood ? d.h.decadal.idx : -1) };
    },
    tag(date) {
      const p = periodAt(date);
      return p ? { text: `${p.raw.yearGz}年・${p.title}${p.badge ? `・${p.badge}` : ''}`, period: p } : null;
    },
    rules: [
      '排盤：用出生日期換算農曆，年干支以正月初一換年（八字以立春換年，兩套的年干支在立春和春節之間可能不同）。出生時間照當地鐘錶時間，沒有換算真太陽時，也沒有處理夏令時間；時辰差一個，整張盤都不同。',
      '晚子時（23:00–23:59）算當天的子時，跟八字的日柱一致，不換到隔天。',
      '閏月以十五日為界：閏月初一到十五算本月，十六日以後算下個月。出生在閏月、流月遇到閏月都照這個規則。',
      '安星：十四主星、左輔右弼、文昌文曲、天魁天鉞、祿存、天馬、擎羊陀羅、火星鈴星、地空地劫。火星鈴星依年支和時辰起，地空地劫依時辰起。亮度分廟、旺、得、利、平、不、陷。安星規則和亮度表依 iztro 2.7.1 的預設設定。',
      '四化表：甲廉破武陽、乙機梁紫陰、丙同機昌廉、丁陰同機巨、戊貪陰弼機、己武貪梁曲、庚陽武陰同、辛巨陽曲昌、壬梁紫左武、癸破巨陰貪。庚、壬、戊干在各派有不同說法，網站用上面這一套。',
      '大限：陽男陰女從命宮順時針走，陰男陽女逆時針走，起運歲數等於五行局數，每宮十年（虛歲）。沒填性別就不排大限。大限四化用大限宮位的天干起。',
      '流年：以正月初一換年，流年命宮在當年地支的宮位，流年四化用當年天干起。虛歲以正月初一加一歲。',
      '流月：以農曆月為一段，月份照西曆日期標出起訖。流月命宮用斗君起：從流年命宮逆數到出生月，再順數到出生時辰，是正月的宮位，之後每月順推一宮；有的流派直接用月支，網站用斗君。流月四化用當月天干（五虎遁）起。',
      '每一段大限的解讀：大限命宮落在本命哪一宮、宮內主星（空宮借對宮）、大限四化落點和化忌沖對宮、大限四化疊上生年四化（忌上加忌、祿入生年忌宮、忌入生年祿宮），再看大限命宮的三方四正有幾顆六吉星、六煞星和大限祿權科忌，助力和阻力相減判斷整體。十年裡每一年列出流年命宮和流年化忌的宮位。',
      '紫微斗數不打分數：每年、每個月都有三個吉化和一個化忌，算總分會天生偏正，而且紫微本來就分宮看，所以只寫四化落在哪一宮，沒有等級。',
    ],
  };
}

export const LEVEL_TABLE = B.LEVELS;
