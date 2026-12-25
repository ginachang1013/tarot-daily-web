// 八字流月：用 lunar-javascript（6tail，MIT）排四柱、算流年流月干支，
// 再用固定的參考規則（十神喜忌＋地支沖合）給分。規則是簡化版的扶抑法，不是準確預測。

export const GANS = '甲乙丙丁戊己庚辛壬癸';
export const ZHIS = '子丑寅卯辰巳午未申酉戌亥';
const EL = ['木', '火', '土', '金', '水'];
const ganEl = (g) => Math.floor(GANS.indexOf(g) / 2);
const ganYang = (g) => GANS.indexOf(g) % 2 === 0;
// 地支藏干：第一個是本氣
export const HIDE = {
  子: ['癸'], 丑: ['己', '癸', '辛'], 寅: ['甲', '丙', '戊'], 卯: ['乙'], 辰: ['戊', '乙', '癸'], 巳: ['丙', '庚', '戊'],
  午: ['丁', '己'], 未: ['己', '丁', '乙'], 申: ['庚', '壬', '戊'], 酉: ['辛'], 戌: ['戊', '辛', '丁'], 亥: ['壬', '甲'],
};
const HIDE_W = { 1: [1], 2: [0.7, 0.3], 3: [0.6, 0.3, 0.1] };
const CHONG = ['子午', '丑未', '寅申', '卯酉', '辰戌', '巳亥'];
const HE6 = ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未'];
const pairIn = (list, a, b) => list.includes(a + b) || list.includes(b + a);
// 月支對應的節（換月的節氣）
export const JIE_OF = { 寅: '立春', 卯: '驚蟄', 辰: '清明', 巳: '立夏', 午: '芒種', 未: '小暑', 申: '立秋', 酉: '白露', 戌: '寒露', 亥: '立冬', 子: '大雪', 丑: '小寒' };

export const GROUP = { 比肩: '比劫', 劫財: '比劫', 食神: '食傷', 傷官: '食傷', 偏財: '財', 正財: '財', 七殺: '官殺', 正官: '官殺', 偏印: '印', 正印: '印' };

/** 十神：以日主 dm 看另一個天干 g */
export function tenGod(dm, g) {
  const a = ganEl(dm), b = ganEl(g), same = ganYang(dm) === ganYang(g);
  const d = (b - a + 5) % 5; // 0 同我、1 我生、2 我剋、3 剋我、4 生我
  return [['比肩', '劫財'], ['食神', '傷官'], ['偏財', '正財'], ['七殺', '正官'], ['偏印', '正印']][d][same ? 0 : 1];
}
export const element = (g) => EL[ganEl(g)];
export const zhiElement = (z) => element(HIDE[z][0]);

// lunar-javascript 是傳統 script，第一次用到才載入（約 430KB，service worker 會快取）
let libPromise = null;
export function loadLunar() {
  if (globalThis.Solar && globalThis.EightChar) return Promise.resolve(globalThis);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/lunar.js';
      s.onload = () => resolve(globalThis);
      s.onerror = () => { libPromise = null; reject(new Error('曆法資料載入失敗')); };
      document.head.appendChild(s);
    });
  }
  return libPromise;
}

const split = (gz) => ({ gan: gz[0], zhi: gz[1] });

/**
 * 排命盤。birth = { date: 'YYYY-MM-DD', time: 'HH:MM' | '' }
 * 沒有時間：只排年月日三柱，用中午排；出生當天剛好交節氣（或立春）時標出來。
 */
export function natalChart(lib, birth) {
  const [y, m, d] = birth.date.split('-').map(Number);
  const hasTime = !!birth.time;
  const [hh, mi] = hasTime ? birth.time.split(':').map(Number) : [12, 0];
  const ec = lib.Solar.fromYmdHms(y, m, d, hh, mi, 0).getLunar().getEightChar();
  const pillars = [
    { key: 'year', name: '年柱', ...split(ec.getYear()) },
    { key: 'month', name: '月柱', ...split(ec.getMonth()) },
    { key: 'day', name: '日柱', ...split(ec.getDay()) },
  ];
  if (hasTime) pillars.push({ key: 'time', name: '時柱', ...split(ec.getTime()) });
  const notes = [];
  if (!hasTime) {
    const at = (h, mm) => lib.Solar.fromYmdHms(y, m, d, h, mm, 0).getLunar().getEightChar();
    const a = at(0, 0), b = at(23, 59);
    if (a.getMonth() !== b.getMonth() || a.getYear() !== b.getYear()) {
      notes.push(`出生當天剛好交節氣，月柱${a.getYear() !== b.getYear() ? '和年柱' : ''}要看出生時間：這裡用中午排成「${ec.getMonth()}月」。知道時間的話補上會比較準。`);
    }
  } else if (hh === 23) {
    notes.push('23 點後出生：各派對日柱要不要算到隔天看法不同，這裡日柱算當天。');
  }
  const dm = pillars[2].gan;
  for (const p of pillars) {
    p.ganGod = p.key === 'day' ? '日主' : tenGod(dm, p.gan);
    p.hide = HIDE[p.zhi].map((g) => ({ gan: g, god: tenGod(dm, g) }));
  }
  // 五行分布：天干各 1，地支依藏干比例分 1（月支 2，代表得令）
  const dist = [0, 0, 0, 0, 0];
  let support = 0, total = 0;
  const supportEls = [ganEl(dm), (ganEl(dm) + 4) % 5];
  for (const p of pillars) {
    dist[ganEl(p.gan)] += 1;
    if (p.key !== 'day') { total += 1; if (supportEls.includes(ganEl(p.gan))) support += 1; }
    const w = HIDE_W[HIDE[p.zhi].length];
    const mult = p.key === 'month' ? 2 : 1;
    HIDE[p.zhi].forEach((g, i) => {
      dist[ganEl(g)] += w[i];
      total += w[i] * mult;
      if (supportEls.includes(ganEl(g))) support += w[i] * mult;
    });
  }
  const ratio = support / total;
  const strength = ratio >= 0.55 ? 'strong' : ratio <= 0.45 ? 'weak' : 'balanced';
  const fav = strength === 'strong' ? ['食傷', '財', '官殺'] : strength === 'weak' ? ['印', '比劫'] : [];
  const unfav = strength === 'strong' ? ['比劫', '印'] : strength === 'weak' ? ['食傷', '財', '官殺'] : [];
  // 格局：月令本氣的十神（簡化版，不看透干）
  const mGod = tenGod(dm, HIDE[pillars[1].zhi][0]);
  const geju = mGod === '比肩' ? '建祿格' : mGod === '劫財' ? '月刃格' : mGod + '格';
  // 大運：要性別才能決定順逆
  let dayun = null;
  if (birth.gender === '男' || birth.gender === '女') {
    const yun = ec.getYun(birth.gender === '男' ? 1 : 0);
    const ss = yun.getStartSolar();
    dayun = {
      forward: yun.isForward(), startMonth: ss.getMonth(), startDay: ss.getDay(),
      list: yun.getDaYun(10).filter((d) => d.getGanZhi()).map((d) => {
        const gz = d.getGanZhi();
        return { gz, gan: gz[0], zhi: gz[1], startYear: d.getStartYear(), endYear: d.getEndYear(), startAge: d.getStartAge(), endAge: d.getEndAge(), stemGod: tenGod(dm, gz[0]), branchGod: tenGod(dm, HIDE[gz[1]][0]) };
      }),
    };
  }
  return { birth, hasTime, pillars, dm, dmElement: element(dm), dist: dist.map((v, i) => ({ el: EL[i], v: Math.round(v * 10) / 10 })), ratio, strength, fav, unfav, notes, geju, gejuGod: mGod, dayun };
}

const POS_NAME = { year: '年支', month: '月支', day: '日支', time: '時支' };
const CHONG_PTS = { year: -1, month: -1, day: -2, time: -1 };
const HE_PTS = { year: 0.5, month: 0.5, day: 1, time: 0.5 };

/** 一組干支（流年或流月）對命盤的分數與明細 */
export function scorePillar(chart, gz) {
  const { gan, zhi } = split(gz);
  const items = [];
  const judge = (god) => (chart.fav.includes(GROUP[god]) ? 'fav' : chart.unfav.includes(GROUP[god]) ? 'unfav' : 'mid');
  const stemGod = tenGod(chart.dm, gan);
  const sj = judge(stemGod);
  items.push({ kind: 'stem', label: `天干 ${gan}：${stemGod}`, god: stemGod, judge: sj, pts: sj === 'fav' ? 2 : sj === 'unfav' ? -2 : 0 });
  const main = HIDE[zhi][0];
  const branchGod = tenGod(chart.dm, main);
  const bj = judge(branchGod);
  items.push({ kind: 'branch', label: `地支 ${zhi}（本氣 ${main}）：${branchGod}`, god: branchGod, judge: bj, pts: bj === 'fav' ? 1 : bj === 'unfav' ? -1 : 0 });
  for (const p of chart.pillars) {
    if (pairIn(CHONG, zhi, p.zhi)) items.push({ kind: 'chong', pos: p.key, label: `${zhi}沖${p.zhi}（${POS_NAME[p.key]}）`, pts: CHONG_PTS[p.key] });
    if (pairIn(HE6, zhi, p.zhi)) items.push({ kind: 'he', pos: p.key, label: `${zhi}${p.zhi}六合（${POS_NAME[p.key]}）`, pts: HE_PTS[p.key] });
  }
  const score = items.reduce((s, i) => s + i.pts, 0);
  return { gz, gan, zhi, stemGod, branchGod, items, score, level: levelOf(score) };
}

/** 這張命盤遇到 60 甲子的平均分數。身弱的人忌神組比喜用組多，不校正的話大多數月份天生偏扣分 */
export function baseline(chart) {
  let sum = 0;
  for (let i = 0; i < 60; i++) sum += scorePillar(chart, GANS[i % 10] + ZHIS[i % 12]).score;
  return sum / 60;
}

export const LEVELS = [
  { min: 2.5, name: '有利', dots: 5 },
  { min: 1, name: '略有利', dots: 4 },
  { min: -0.5, name: '持平', dots: 3 },
  { min: -2, name: '略費力', dots: 2 },
  { min: -Infinity, name: '費力', dots: 1 },
];
export const levelOf = (score) => LEVELS.find((l) => score >= l.min);

const toDate = (s) => new Date(s.getYear(), s.getMonth() - 1, s.getDay(), s.getHour(), s.getMinute(), s.getSecond());

/** 某個時間點所在的流年、流月（以節氣換月、立春換年） */
export function pillarsAt(lib, date) {
  const l = lib.Solar.fromYmdHms(date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), 0).getLunar();
  return { year: l.getYearInGanZhiExact(), month: l.getMonthInGanZhiExact() };
}

/** 一個八字年（立春到下一個立春）的 12 個流月，start/end 是交節的時間 */
export function monthsOfYear(lib, year) {
  let jie = lib.Solar.fromYmd(year, 2, 20).getLunar().getPrevJie();
  const out = [];
  for (let i = 0; i < 12; i++) {
    const start = toDate(jie.getSolar());
    const probe = new Date(start.getTime() + 36 * 3600 * 1000);
    const pl = pillarsAt(lib, probe);
    const next = lib.Solar.fromYmdHms(probe.getFullYear(), probe.getMonth() + 1, probe.getDate(), probe.getHours(), 0, 0).getLunar().getNextJie();
    out.push({ gz: pl.month, yearGz: pl.year, start, end: toDate(next.getSolar()), jie: JIE_OF[pl.month[1]] });
    jie = next;
  }
  return out;
}

/** 某個日期屬於哪個八字年（立春前算前一年） */
export function baziYearOf(lib, date) {
  const months = monthsOfYear(lib, date.getFullYear());
  return date < months[0].start ? date.getFullYear() - 1 : date.getFullYear();
}

// ---------- 本命解讀用 ----------
/** 出生月份對日主：旺相休囚死 */
export function wangShuai(dm, monthZhi) {
  const a = ganEl(dm), m = ganEl(HIDE[monthZhi][0]);
  const d = (a - m + 5) % 5; // 月令到日主的關係
  return ['旺', '相', '死', '囚', '休'][d];
}

/** 十神分組的份量（天干各 1，地支依藏干比例），日主本身不算 */
export function godWeights(chart) {
  const w = { 比劫: 0, 食傷: 0, 財: 0, 官殺: 0, 印: 0 };
  const seen = {};
  let total = 0;
  for (const p of chart.pillars) {
    if (p.key !== 'day') { const g = tenGod(chart.dm, p.gan); w[GROUP[g]] += 1; total += 1; seen[g] = (seen[g] || 0) + 1; }
    const ws = HIDE_W[HIDE[p.zhi].length];
    HIDE[p.zhi].forEach((gan, i) => { const g = tenGod(chart.dm, gan); w[GROUP[g]] += ws[i]; total += ws[i]; seen[g] = (seen[g] || 0) + ws[i]; });
  }
  return { w, total, seen };
}

// ---------- 流年、流月的細節 ----------
const GAN_HE = ['甲己', '乙庚', '丙辛', '丁壬', '戊癸'];
/** 十神分組對這個日主是哪個五行 */
export function groupElement(dm, group) {
  const k = ['比劫', '食傷', '財', '官殺', '印'].indexOf(group);
  return EL[(ganEl(dm) + k) % 5];
}
/** 對這張命盤是喜用、忌神或都不是 */
export const judgeOf = (chart, god) => (chart.fav.includes(GROUP[god]) ? 'fav' : chart.unfav.includes(GROUP[god]) ? 'unfav' : 'mid');
/** 一組干支跟命盤四柱的關係：地支沖、六合，天干五合，伏吟 */
export function relations(chart, gz) {
  const { gan, zhi } = split(gz);
  const out = [];
  for (const p of chart.pillars) {
    if (p.gan + p.zhi === gz) { out.push({ kind: 'fuyin', pos: p.key, p }); continue; }
    if (pairIn(CHONG, zhi, p.zhi)) out.push({ kind: 'chong', pos: p.key, p });
    if (pairIn(HE6, zhi, p.zhi)) out.push({ kind: 'he', pos: p.key, p });
    if (pairIn(GAN_HE, gan, p.gan)) out.push({ kind: 'ganhe', pos: p.key, p });
  }
  return out;
}
/** 兩個地支：沖、合或無 */
export const zhiRel = (a, b) => (pairIn(CHONG, a, b) ? 'chong' : pairIn(HE6, a, b) ? 'he' : null);
/** 某一年所在的大運 */
export const dayunAt = (chart, y) => chart.dayun?.list.find((d) => y >= d.startYear && y <= d.endYear) || null;
