// 八字流月：用 lunar-javascript（6tail，MIT）排四柱、算流年流月干支，
// 再用固定的參考規則（十神喜忌＋地支沖合）給分。規則是簡化版的扶抑法，不是準確預測。

import { birthMoment, at8, clockNote, sunNote } from './places.js';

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
// 三合局：[三個地支, 化出的五行]，中間那個是中神（子午卯酉），半合要有中神
export const SANHE = [['申子辰', 4], ['亥卯未', 0], ['寅午戌', 1], ['巳酉丑', 3]];
// 相刑：寅巳申無恩之刑、丑戌未恃勢之刑、子卯無禮之刑，辰午酉亥自刑
const XING = { 寅巳: '無恩之刑', 巳申: '無恩之刑', 寅申: '無恩之刑', 丑戌: '恃勢之刑', 戌未: '恃勢之刑', 丑未: '恃勢之刑', 子卯: '無禮之刑' };
const ZIXING = '辰午酉亥';
const HAI = ['子未', '丑午', '寅巳', '卯辰', '申亥', '酉戌'];
const xingOf = (a, b) => (a === b ? (ZIXING.includes(a) ? '自刑' : null) : XING[a + b] || XING[b + a] || null);
/** 兩個地支之間的刑、害（相沖的刑不另算，沖比較重） */
export function xingHai(a, b) {
  const out = [];
  const x = xingOf(a, b);
  if (x && !pairIn(CHONG, a, b)) out.push({ kind: 'xing', name: x });
  if (pairIn(HAI, a, b)) out.push({ kind: 'hai' });
  return out;
}
/** 一個地支加上命盤裡的地支，能不能組成三合或半合 */
export function sanheWith(zhi, pillars) {
  const out = [];
  for (const [set, el] of SANHE) {
    if (!set.includes(zhi)) continue;
    const others = [...set].filter((z) => z !== zhi);
    const hit = others.map((z) => pillars.find((p) => p.zhi === z)).filter(Boolean);
    if (hit.length === 2) out.push({ kind: 'sanhe', el: EL[el], set, ps: hit });
    else if (hit.length === 1 && (zhi === set[1] || hit[0].zhi === set[1])) out.push({ kind: 'banhe', el: EL[el], set, ps: hit });
  }
  return out;
}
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
  const hasTime = !!birth.time;
  const ecOf = (p) => lib.Solar.fromYmdHms(p.y, p.m, p.d, p.hh, p.mi, 0).getLunar().getEightChar();
  // 年柱、月柱看節氣：節氣資料是東八區時間，所以用出生的實際時刻換成東八區來比；日柱、時柱看當地標準時間（選了真太陽時就用真太陽時）
  const born = birthMoment(birth);
  const ecT = ecOf(at8(born.utc)), ec = ecOf(born.clock);
  const pillars = [
    { key: 'year', name: '年柱', ...split(ecT.getYear()) },
    { key: 'month', name: '月柱', ...split(ecT.getMonth()) },
    { key: 'day', name: '日柱', ...split(ec.getDay()) },
  ];
  if (hasTime) pillars.push({ key: 'time', name: '時柱', ...split(ec.getTime()) });
  const notes = [];
  if (!hasTime) {
    const at = (h, mm) => ecOf(at8(birthMoment(birth, h, mm).utc));
    const a = at(0, 0), b = at(23, 59);
    if (a.getMonth() !== b.getMonth() || a.getYear() !== b.getYear()) {
      notes.push(`出生當天剛好交節氣，月柱${a.getYear() !== b.getYear() ? '和年柱' : ''}要看出生時間：這裡用中午排成「${ecT.getMonth()}月」。知道時間的話補上會比較準。`);
    }
  } else if (born.clock.hh === 23) {
    notes.push('23 點後出生：各派對日柱要不要算到隔天看法不同，這裡日柱算當天。');
  }
  notes.push(...[clockNote(birth), sunNote(birth)].filter(Boolean));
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
  // 五行裡生扶日主的佔兩種，平均就是四成左右；界線用古書命例的身強、身弱來定
  const strength = ratio >= STRONG_AT ? 'strong' : ratio <= WEAK_AT ? 'weak' : 'balanced';
  // 大運：要性別才能決定順逆
  let dayun = null;
  if (birth.gender === '男' || birth.gender === '女') {
    const yun = ecT.getYun(birth.gender === '男' ? 1 : 0);
    const ss = yun.getStartSolar();
    dayun = {
      forward: yun.isForward(), startMonth: ss.getMonth(), startDay: ss.getDay(),
      list: yun.getDaYun(10).filter((d) => d.getGanZhi()).map((d) => {
        const gz = d.getGanZhi();
        return { gz, gan: gz[0], zhi: gz[1], startYear: d.getStartYear(), endYear: d.getEndYear(), startAge: d.getStartAge(), endAge: d.getEndAge(), stemGod: tenGod(dm, gz[0]), branchGod: tenGod(dm, HIDE[gz[1]][0]) };
      }),
    };
  }
  const chart = { birth, hasTime, pillars, dm, dmElement: element(dm), dist: dist.map((v, i) => ({ el: EL[i], v: Math.round(v * 10) / 10 })), ratio, strength, notes, dayun };
  // 格局：月令藏干透干取格，再看成格、破格和救應
  chart.gejuA = gejuAnalysis(chart);
  Object.assign(chart, decideFav({ pillars, dm, dist, ratio, strength, geju: chart.gejuA }));
  chart.edge = edgeOf(chart, { pillars, dm, dist, ratio });
  chart.extreme = extremeOf(chart);
  chart.geju = chart.special ? chart.special.name : chart.gejuA.name;
  chart.gejuGod = chart.gejuA.base.god;
  return chart;
}

const GROUPS = ['比劫', '食傷', '財', '官殺', '印'];
/** 某個五行對日主是哪一組十神 */
const groupOfEl = (dm, el) => GROUPS[(el - ganEl(dm) + 5) % 5];
const HUA = { 甲己: 2, 乙庚: 3, 丙辛: 4, 丁壬: 0, 戊癸: 1 }; // 天干五合化出的五行（土金水木火）
const huaOf = (a, b) => HUA[a + b] ?? HUA[b + a];

/**
 * 決定喜用忌神，依序看：
 * 1. 化氣格（《子平真詮》《滴天髓》的條件）：日干和月干或時干五合，只合一個；化出的五行是月令本氣（化神當令）；
 *    其他天干沒有剋化神的；日干在地支的本氣、中氣都沒有根（只剩餘氣不算有根）。喜化神和生化神的五行，忌剋化神的五行。
 * 2. 從格（《滴天髓》從象）：日干在地支的本氣、中氣都沒有根，印在地支也沒有力（天干的比劫、印沒有根就幫不上忙）；
 *    月令就是最旺的那一組（食傷、財、官殺），它佔三組的一半以上，而且沒有另一股力量跟它相剋 → 從弱。
 *    月令是比劫或印，幫身比例 75% 以上（天干透食傷時要 80%），天干沒有財和官殺，地支的官殺不到 0.3 → 從強，喜印比劫，忌財官殺。
 * 3. 一般命盤用扶抑（身強身弱）；中和的命盤用格局：喜相神、忌破格的十神。最後看調候（《窮通寶鑑》）：
 *    生在子、丑月（大雪到立春）命盤偏寒需要火，生在午、未月（芒種到立秋）偏熱需要水；命盤裡這個五行不到 1 份時，它所屬的十神算喜用。
 *    亥月剛入冬、巳月剛入夏，只有金水（或木火）佔六成以上、明顯偏寒（或偏熱）時才看；原本是忌神的改成不算喜忌，原本不算喜忌的改成喜用。
 */
function decideFav({ pillars, dm, dist, ratio, strength, geju }) {
  const dmEl = ganEl(dm);
  const others = pillars.filter((p) => p.key !== 'day');
  const inZhi = (el, maxIdx) => pillars.reduce((sum, p) => sum + HIDE[p.zhi].reduce((x, g, i) => x + (i < maxIdx && ganEl(g) === el ? HIDE_W[HIDE[p.zhi].length][i] : 0), 0), 0);
  const rooted = inZhi(dmEl, 2) > 0;
  const monthEl = ganEl(HIDE[pillars[1].zhi][0]);
  const els = (gs) => gs.map((g) => EL[g]);
  // 1. 化氣格
  const partners = pillars.filter((p) => (p.key === 'month' || p.key === 'time') && huaOf(dm, p.gan) !== undefined);
  const sameStem = others.filter((p) => partners.length && p.gan === partners[0].gan).length;
  if (partners.length === 1 && sameStem === 1 && !rooted) {
    const h = huaOf(dm, partners[0].gan);
    const keH = (h + 3) % 5; // 剋化神的五行
    const blocked = others.some((p) => p !== partners[0] && ganEl(p.gan) === keH);
    if (monthEl === h && !blocked) {
      const favEl = [h, (h + 4) % 5];
      return {
        fav: favEl.map((e) => groupOfEl(dm, e)), unfav: [groupOfEl(dm, keH)], tiaohou: null,
        special: { kind: 'hua', name: `化${EL[h]}格`, el: EL[h], with: partners[0], favEl: els(favEl), unfavEl: [EL[keH]] },
      };
    }
  }
  // 2. 從格
  const stemGroups = others.map((p) => GROUP[tenGod(dm, p.gan)]);
  const monthGroup = groupOfEl(dm, monthEl);
  const w = { 食傷: 0, 財: 0, 官殺: 0 };
  for (const [i, v] of dist.entries()) { const g = groupOfEl(dm, i); if (g in w) w[g] += v; }
  const yinEl = (dmEl + 4) % 5;
  const yinMain = pillars.some((p) => ganEl(HIDE[p.zhi][0]) === yinEl);
  if (!rooted && !yinMain && inZhi(yinEl, 3) <= 0.35 && w[monthGroup] >= (w.食傷 + w.財 + w.官殺) / 2) {
    const clash = { 食傷: w.官殺, 財: 0, 官殺: w.食傷 }[monthGroup];
    if (clash <= w[monthGroup] * 0.3) {
      const C = { 食傷: ['從兒格', ['食傷', '財'], ['印', '官殺']], 財: ['從財格', ['財', '食傷', '官殺'], ['比劫', '印']], 官殺: ['從殺格', ['官殺', '財'], ['食傷', '比劫', '印']] }[monthGroup];
      return { fav: C[1], unfav: C[2], tiaohou: null, special: { kind: 'congWeak', name: C[0], top: monthGroup } };
    }
  }
  const outlet = stemGroups.includes('食傷'); // 天干透食傷就有洩秀的出口，要更一面倒才算從強
  if (ratio >= (outlet ? 0.8 : 0.75) && (monthGroup === '比劫' || monthGroup === '印') && !stemGroups.includes('財') && !stemGroups.includes('官殺') && w.官殺 < 0.3) {
    return { fav: ['印', '比劫'], unfav: ['財', '官殺'], tiaohou: null, special: { kind: 'congStrong', name: '從強格' } };
  }
  // 3. 扶抑；中和用格局
  let fav, unfav;
  if (strength === 'balanced') ({ fav, unfav } = gejuFav(geju));
  else [fav, unfav] = strength === 'strong' ? [['食傷', '財', '官殺'], ['比劫', '印']] : [['印', '比劫'], ['食傷', '財', '官殺']];
  let tiaohou = null;
  const mz = pillars[1].zhi;
  const cl = climateOf(mz, dist), need = cl?.on ? cl.need : null; // 火 or 水
  if (need !== null && dist[need] < 1) {
    const g = groupOfEl(dm, need);
    tiaohou = { el: EL[need], group: g, season: need === 1 ? 'cold' : 'hot', when: cl.when, agree: fav.includes(g), soft: cl.edge && unfav.includes(g) };
    // 亥、巳月調候的需要沒那麼急：原本是忌神的只改成不算喜忌，不直接變喜用
    if (tiaohou.soft) unfav = unfav.filter((x) => x !== g);
    else if (!fav.includes(g)) { fav = [...fav, g]; unfav = unfav.filter((x) => x !== g); }
  }
  return { fav, unfav, special: null, tiaohou };
}
/** 出生月份的冷熱。子丑月冷、午未月熱，一律看調候；亥月、巳月只在命盤裡冷（金水）或熱（木火）的五行佔 CLIMATE_AT 以上時才看 */
const CLIMATE_AT = 0.6;
export function climateOf(mz, dist) {
  const cold = '亥子丑'.includes(mz), hot = '巳午未'.includes(mz);
  if (!cold && !hot) return null;
  const need = cold ? 1 : 4, edge = '亥巳'.includes(mz);
  const share = (cold ? dist[3] + dist[4] : dist[0] + dist[1]) / dist.reduce((a, v) => a + v, 0);
  const pct = Math.floor(share * 100 + 1e-9), side = cold ? '金和水' : '木和火';
  const on = !edge || share >= CLIMATE_AT;
  return { need, el: EL[need], edge, on, pct, side, when: edge ? `剛入${cold ? '冬' : '夏'}，${side}又佔了 ${pct}%` : cold ? '正值冬天' : '正值盛夏' };
}
/** 中和的命盤照格局定喜忌：相神那一組是喜用，會破格的那一組是忌神；格局本身那一組不算喜忌 */
function gejuFav(ga) {
  const own = GROUP[ga.base.god], grp = (x) => GROUP[x] || x;
  const fav = [...new Set(ga.xiang.map(grp))].filter((g) => g !== own || ga.kind === 'lu');
  const unfav = [...new Set([...ga.po.map(grp), ...(ga.kind === 'lu' ? ['比劫'] : [])])].filter((g) => !fav.includes(g) && (g !== own || ga.kind === 'lu'));
  return { fav, unfav };
}

const POS_NAME = { year: '年支', month: '月支', day: '日支', time: '時支' };

const r1 = (n) => Math.round(n * 10) / 10 || 0;
/** 某個十神對命盤的好壞：喜用 1、忌神 −1、不算喜忌 0。格局成立時，相神就算是忌神也只扣一半（它同時在幫格局）。
 *  命盤靠近身強身弱的界線時，界線兩邊看法不同的十神再打折（見 edgeOf）；raw = 不打折，用來判斷喜忌的名稱 */
function godValue(chart, god, raw) {
  const g = GROUP[god], k = raw ? 1 : godFactor(chart, g);
  if (chart.fav.includes(g)) return k;
  if (!chart.unfav.includes(g)) return 0;
  return (isXiang(chart, god) ? -0.5 : -1) * k;
}
export const godFactor = (chart, g) => (chart.edge?.groups.includes(g) ? chart.edge.factor : 1);
/** 身強身弱是連續的比例，界線上下差一點，喜忌就可能相反。所以離界線 EDGE 以內時，
 *  換到另一邊會改變好壞的十神只算一部分：剛好在界線上算 EDGE_MIN，離開 EDGE 以上算全部 */
const WEAK_AT = 0.38, STRONG_AT = 0.48, EDGE = 0.03, EDGE_MIN = 0.25;
function edgeOf(chart, parts) {
  if (chart.special) return null;
  const { ratio, strength } = chart;
  const at = Math.abs(ratio - WEAK_AT) <= Math.abs(ratio - STRONG_AT) ? WEAK_AT : STRONG_AT;
  const dist = Math.abs(ratio - at);
  if (dist >= EDGE) return null;
  const other = strength === 'balanced' ? (at === WEAK_AT ? 'weak' : 'strong') : 'balanced';
  const o = decideFav({ ...parts, strength: other, geju: gejuAnalysis({ ...chart, strength: other }) });
  const side = (x, g) => (x.fav.includes(g) ? 1 : x.unfav.includes(g) ? -1 : 0);
  const groups = GROUPS.filter((g) => side(chart, g) !== 0 && side(chart, g) !== side(o, g));
  if (!groups.length) return null;
  return { at, other, groups, factor: Math.round((EDGE_MIN + (1 - EDGE_MIN) * (dist / EDGE)) * 10) / 10 };
}
/** 一面倒的命盤：日主幾乎沒有根、又不合從格條件，或強到底、財官沒有根。《子平真詮評註》照扶抑看，任鐵樵註的《滴天髓》主張順勢，喜忌會相反 */
function extremeOf(chart) {
  if (chart.special) return null;
  const root = (group, maxIdx) => { const el = groupElement(chart.dm, group); return chart.pillars.reduce((s, p) => s + HIDE[p.zhi].reduce((x, g, i) => x + (i < maxIdx && element(g) === el ? HIDE_W[HIDE[p.zhi].length][i] : 0), 0), 0); };
  if (chart.ratio <= 0.25 && !root('比劫', 2) && !root('印', 1)) return 'weak';
  if (chart.ratio >= 0.7 && root('官殺', 3) < 0.35 && root('財', 3) < 0.7) return 'strong';
  return null;
}
/** 是不是格局的相神（從格、化格不看；格局破了又沒有救應時相神發揮不了，也不算） */
export const isXiang = (chart, god) => !chart.special && chart.gejuA.status !== 'po' && chart.gejuA.xiang.some((x) => x === god || x === GROUP[god]);
/** 一個地支對命盤的好壞（−1 到 1）：藏干依份量加總 */
export function zhiValue(chart, zhi, raw) {
  const w = HIDE_W[HIDE[zhi].length];
  return r1(HIDE[zhi].reduce((s, g, i) => s + w[i] * godValue(chart, tenGod(chart.dm, g), raw), 0));
}
/** 這個地支整體算喜用、忌神，還是差不多抵消 */
export const zhiJudge = (chart, zhi) => { const v = zhiValue(chart, zhi, true); return v >= 0.3 ? 'fav' : v <= -0.3 ? 'unfav' : 'mid'; };

/**
 * 一組干支（流年或流月）對命盤的分數與明細。
 * 天干：喜 +2、忌 −2。地支：藏干依份量計，最多 ±1。
 * 沖：看被沖的地支對你是好是壞，沖到喜用扣最多，沖到忌神反而加一點；六合：合住忌神加分，合住喜用不加不減。
 * 命盤裡同一個地支出現兩次，沖合刑害只算一次（取份量重的那一柱）。
 */
export function scorePillar(chart, gz) {
  const { gan, zhi } = split(gz);
  const items = [];
  const judge = (god) => (chart.fav.includes(GROUP[god]) ? 'fav' : chart.unfav.includes(GROUP[god]) ? 'unfav' : 'mid');
  const stemGod = tenGod(chart.dm, gan);
  items.push({ kind: 'stem', label: `天干 ${gan}：${stemGod}`, god: stemGod, judge: judge(stemGod), xiang: judge(stemGod) === 'unfav' && isXiang(chart, stemGod), edge: godFactor(chart, GROUP[stemGod]), pts: r1(2 * godValue(chart, stemGod)) });
  const branchGod = tenGod(chart.dm, HIDE[zhi][0]);
  items.push({ kind: 'branch', label: `地支 ${zhi}（藏 ${HIDE[zhi].map((g) => `${g}${tenGod(chart.dm, g)}`).join('、')}）`, god: branchGod, judge: judge(branchGod), pts: zhiValue(chart, zhi) });
  const byZhi = new Map();
  for (const p of chart.pillars) { if (!byZhi.has(p.zhi)) byZhi.set(p.zhi, []); byZhi.get(p.zhi).push(p); }
  for (const [z, ps] of byZhi) {
    const W = ps.some((p) => p.key === 'day') ? 2 : 1;
    const main = ps.find((p) => p.key === 'day') || ps[0];
    const at = ps.map((p) => POS_NAME[p.key]).join('、');
    const v = zhiValue(chart, z), what = { fav: '，喜用', unfav: '，忌神', mid: '' }[zhiJudge(chart, z)];
    if (pairIn(CHONG, zhi, z)) items.push({ kind: 'chong', pos: main.key, label: `${zhi}沖${z}（${at}${what}）`, pts: r1(-W * (0.25 + 0.75 * v)) });
    if (pairIn(HE6, zhi, z)) items.push({ kind: 'he', pos: main.key, label: `${zhi}${z}六合（${at}${what}）`, pts: r1((W / 2) * (0.5 - 0.5 * v)) });
    const xh = xingHai(zhi, z);
    if (xh.length) items.push({ kind: 'xinghai', pos: main.key, label: `${zhi}${z}${xh.map((x) => (x.kind === 'xing' ? '相刑' : '相害')).join('又')}（${at}）`, pts: -W / 2 });
  }
  for (const r of sanheWith(zhi, chart.pillars)) {
    const g = groupOfEl(chart.dm, EL.indexOf(r.el));
    const j = chart.fav.includes(g) ? 'fav' : chart.unfav.includes(g) ? 'unfav' : 'mid';
    const w = r.kind === 'sanhe' ? 1 : 0.5;
    items.push({ kind: r.kind, label: `${zhi}${r.ps.map((p) => p.zhi).join('')}${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}（${g}）`, judge: j, edge: godFactor(chart, g), pts: r1((j === 'fav' ? w : j === 'unfav' ? -w : 0) * godFactor(chart, g)) });
  }
  const score = r1(items.reduce((s, i) => s + i.pts, 0));
  return { gz, gan, zhi, stemGod, branchGod, items, score, level: levelOf(score) };
}

/** 這張命盤遇到 60 甲子的平均分數。身弱的人忌神組比喜用組多，不校正的話大多數月份天生偏扣分 */
export function baseline(chart) {
  let sum = 0;
  for (let i = 0; i < 60; i++) sum += scorePillar(chart, GANS[i % 10] + ZHIS[i % 12]).score;
  return sum / 60;
}

/** 大運分前五年、後五年各一個分數。古書主張一步大運十年一起看，所以兩段都同時算天干和地支，只是比重不同：
 *  前五年天干 6 成、地支 4 成；後五年天干 3 成、地支 7 成（大運比流年更重地支）。
 *  兩邊混合後起伏會變小，所以再乘 1.5，讓高低跟流年差不多。
 *  天干 = 喜 +2、忌 −2；地支 = 藏干的喜忌（最多 ±2）＋跟命盤的沖合刑害、三合半合（跟流年同一套分數）。
 *  兩段各自減掉這張命盤遇到 60 甲子的平均，以自己的平常為中線。 */
export function dayunHalves(chart, gz) {
  const half = (g) => {
    const s = scorePillar(chart, g);
    const S = s.items.filter((i) => i.kind === 'stem').reduce((a, i) => a + i.pts, 0);
    const Z = s.items.filter((i) => i.kind !== 'stem').reduce((a, i) => a + (i.kind === 'branch' ? i.pts * 2 : i.pts), 0);
    return { front: 1.5 * (0.6 * S + 0.4 * Z), back: 1.5 * (0.3 * S + 0.7 * Z), items: s.items };
  };
  if (!chart._dyBase) {
    let f = 0, b = 0;
    for (let i = 0; i < 60; i++) { const x = half(GANS[i % 10] + ZHIS[i % 12]); f += x.front; b += x.back; }
    chart._dyBase = { front: f / 60, back: b / 60 };
  }
  const x = half(gz);
  const front = r1(x.front - chart._dyBase.front), back = r1(x.back - chart._dyBase.back);
  return { front, back, frontLevel: levelOf(front), backLevel: levelOf(back), items: x.items, base: { front: r1(chart._dyBase.front), back: r1(chart._dyBase.back) } };
}

/** 等級：中線上下對稱，±1 以內是持平 */
export const LEVELS = [
  { min: 2.5, name: '有利', dots: 5 },
  { min: 1, name: '略有利', dots: 4 },
  { min: -1, name: '持平', dots: 3, open: true },
  { min: -2.5, name: '略費力', dots: 2, open: true },
  { min: -Infinity, name: '費力', dots: 1 },
];
export const levelOf = (score) => LEVELS.find((l) => (l.open ? score > l.min : score >= l.min));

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
const fillT = (x, o) => Object.entries(o).reduce((a, [k, v]) => a.replaceAll(`{${k}}`, v), x);
const SEASON_FEEL = { cold: '寒', hot: '燥熱' };
/** 某一組十神為什麼是這張命盤的喜用、忌神或不算喜忌（t = bazi-texts） */
export function whyText(c, g, t) {
  const j = c.fav.includes(g) ? 'fav' : c.unfav.includes(g) ? 'unfav' : 'mid';
  const sp = c.special;
  const gel = groupElement(c.dm, g);
  if (sp?.kind === 'congWeak') return t.special.congWeak.groups[sp.name][g];
  if (sp) {
    return fillT(t.special[sp.kind][j], { g, gel, el: sp.el || '', top: sp.top || '', rel: gel === sp.el ? `就是化出來的${sp.el}` : `會生${sp.el}` });
  }
  if (c.tiaohou?.soft && g === c.tiaohou.group) return `${g}屬${gel}，照${c.strength === 'balanced' ? '格局' : '身強身弱'}看是忌神，但也是調候需要的五行，兩邊抵銷，不算喜忌。`;
  if (c.tiaohou && g === c.tiaohou.group && !c.tiaohou.agree) return `${g}屬${gel}，是調候需要的五行，所以算喜用。`;
  if (c.strength === 'balanced') return fillT(t.whyGeju[j === 'unfav' && g === '比劫' ? 'bijie' : j] || t.why.balanced[g], { g, geju: c.gejuA.name }) ;
  return t.why[c.strength][g];
}
/** 喜忌的總說明：特殊格局、扶抑、調候 */
export function favIntro(c, t) {
  const sp = c.special, out = [];
  const ratio = Math.round(c.ratio * 100);
  if (sp) {
    const T = t.special[sp.kind];
    const pos = sp.with ? (sp.with.key === 'month' ? '月干' : '時干') : '';
    out.push(fillT(T.intro, { dm: c.dm, pos, gan: sp.with?.gan || '', el: sp.el || '', name: sp.name, ratio, top: sp.top || '' }));
    out.push(fillT(T.summary, { el: sp.el || '', ke: sp.unfavEl ? sp.unfavEl.join('、') : '', fav: c.fav.join('、'), unfav: c.unfav.join('、') }));
    return out;
  }
  const th = c.tiaohou, mz = c.pillars[1].zhi;
  if (c.strength === 'balanced') {
    const f = c.fav.filter((g) => !th || th.agree || g !== th.group);
    out.push(fillT(t.favSummary.balanced, { geju: c.gejuA.name, fav: f.join('、') || '（沒有特別的）', unfav: c.unfav.length ? `；忌${c.unfav.join('、')}` : '' }));
    if (th) out.push(fillT(th.agree ? t.tiao.agree : t.tiao[th.soft ? 'soft' : th.season], { mz, when: th.when, g: th.group, el: th.el, feel: SEASON_FEEL[th.season] }));
  } else if (th && !th.agree) {
    const STR = { strong: '身強', weak: '身弱' }[c.strength];
    const base = c.strength === 'strong' ? [['食傷', '財', '官殺'], ['比劫', '印']] : [['印', '比劫'], ['食傷', '財', '官殺']];
    out.push(fillT(t.tiao.mixed, { str: STR, fav: base[0].join('、'), unfav: base[1].filter((x) => x !== th.group).join('、') }));
  } else out.push(t.favSummary[c.strength]);
  if (th && c.strength !== 'balanced') out.push(fillT(th.agree ? t.tiao.agree : t.tiao[th.soft ? 'soft' : th.season], { mz, when: th.when, g: th.group, el: th.el, feel: SEASON_FEEL[th.season] }));
  return out;
}
/** 命盤靠近身強身弱界線時的說明 */
export function edgeText(c, t) {
  const N = { strong: '身強', weak: '身弱', balanced: '中和' };
  return fillT(t.edge, { a: N[c.strength], b: N[c.edge.other], at: Math.round(c.edge.at * 100), g: c.edge.groups.join('、'), n: String(Math.round(c.edge.factor * 100) / 10) });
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
    for (const x of xingHai(zhi, p.zhi)) out.push({ ...x, pos: p.key, p });
  }
  for (const r of sanheWith(zhi, chart.pillars)) out.push({ ...r, group: groupOfEl(chart.dm, EL.indexOf(r.el)) });
  return out;
}
/** 命盤四柱地支之間的關係 */
export function natalRelations(chart) {
  const ps = chart.pillars, out = [];
  for (let i = 0; i < ps.length; i++) for (let k = i + 1; k < ps.length; k++) {
    const a = ps[i], b = ps[k];
    if (pairIn(CHONG, a.zhi, b.zhi)) out.push({ kind: 'chong', a, b });
    if (pairIn(HE6, a.zhi, b.zhi)) out.push({ kind: 'he', a, b });
    for (const x of xingHai(a.zhi, b.zhi)) out.push({ ...x, a, b });
  }
  for (const [set, el] of SANHE) {
    const hit = [...set].map((z) => ps.find((p) => p.zhi === z));
    const n = hit.filter(Boolean).length;
    if (n === 3) out.push({ kind: 'sanhe', el: EL[el], ps: hit, group: groupOfEl(chart.dm, el) });
    else if (n === 2 && hit[1]) out.push({ kind: 'banhe', el: EL[el], ps: hit.filter(Boolean), group: groupOfEl(chart.dm, el) });
  }
  return out;
}
// 神煞（《三命通會》常見口訣）
const GUIREN = { 甲: '丑未', 戊: '丑未', 庚: '丑未', 乙: '子申', 己: '子申', 丙: '亥酉', 丁: '亥酉', 壬: '巳卯', 癸: '巳卯', 辛: '寅午' };
const WENCHANG = { 甲: '巳', 乙: '午', 丙: '申', 丁: '酉', 戊: '申', 己: '酉', 庚: '亥', 辛: '子', 壬: '寅', 癸: '卯' };
const BY_SANHE = { 桃花: '酉卯午子', 驛馬: '寅申亥巳', 華蓋: '辰戌丑未' }; // 依申子辰、寅午戌、巳酉丑、亥卯未的順序
const sanheIdx = (z) => ['申子辰', '寅午戌', '巳酉丑', '亥卯未'].findIndex((x) => x.includes(z));
/** 這張命盤的神煞落在哪些地支：天乙貴人、文昌看日干；桃花、驛馬、華蓋看年支和日支 */
export function shenshaZhi(chart) {
  const dm = chart.dm, y = chart.pillars[0].zhi, d = chart.pillars[2].zhi;
  const out = { 天乙貴人: [...GUIREN[dm]], 文昌: [WENCHANG[dm]] };
  for (const [k, row] of Object.entries(BY_SANHE)) out[k] = [...new Set([row[sanheIdx(y)], row[sanheIdx(d)]])];
  return out;
}
/** 某個地支是這張命盤的哪些神煞 */
export const shenshaOf = (chart, zhi) => Object.entries(shenshaZhi(chart)).filter(([, zs]) => zs.includes(zhi)).map(([k]) => k);
/** 兩個地支：沖、合或無 */
export const zhiRel = (a, b) => (pairIn(CHONG, a, b) ? 'chong' : pairIn(HE6, a, b) ? 'he' : null);
/** 某一年所在的大運 */
export const dayunAt = (chart, y) => chart.dayun?.list.find((d) => y >= d.startYear && y <= d.endYear) || null;

// ---------------- 格局（子平真詮的取格與成敗） ----------------
// 月刃只有陽干生在帝旺的月（甲卯、庚酉、壬子；丙、戊的午月本氣是丁，照透干取格）；戊生在丑、未月是月劫，不是刃
const isRen = (dm, mz) => ['甲卯', '丙午', '庚酉', '壬子'].includes(dm + mz);
const GEJU_NAME = (dm, god, mz) => (god === '比肩' ? '建祿格' : god === '劫財' ? (isRen(dm, mz) ? '月刃格' : '月劫格') : god + '格');
/** 格局的相神（幫忙成格的）和忌見的（會破格的），依十神 */
const GEJU_RULE = {
  正官: { xiang: ['財', '印'], kind: 'shun' },
  正財: { xiang: ['正官', '食傷'], kind: 'shun' }, 偏財: { xiang: ['正官', '食傷'], kind: 'shun' },
  正印: { xiang: ['官殺', '食傷'], kind: 'shun' }, 偏印: { xiang: ['官殺', '食傷'], kind: 'shun' },
  食神: { xiang: ['財', '七殺'], kind: 'shun' },
  傷官: { xiang: ['財', '印'], kind: 'ni' },
  七殺: { xiang: ['食神', '印'], kind: 'ni' },
  劫財: { xiang: ['官殺'], kind: 'lu' }, 比肩: { xiang: ['正官', '財', '七殺', '食傷'], kind: 'lu' },
};
/**
 * 格局分析：取格（月令藏干透干）、順用逆用、成格、破格和救應。
 * 只看天干透出和地支本氣，不看合化後的變化；結果只寫進解讀，不影響喜忌和分數。
 */
export function gejuAnalysis(c) {
  const dm = c.dm, mp = c.pillars[1], mz = mp.zhi, hide = HIDE[mz];
  const stems = c.pillars.filter((p) => p.key !== 'day').map((p) => ({ gan: p.gan, god: tenGod(dm, p.gan), p }));
  const touOf = (g) => stems.find((s) => s.gan === g);
  // 取格
  const g0 = tenGod(dm, hide[0]);
  let base, how;
  // 四墓月（辰戌丑未）藏干雜（書上叫雜氣），本氣沒透而中氣、餘氣透出時用透出的取格；其他月份只看本氣
  const o = hide.slice(1).find((g) => touOf(g) && GROUP[tenGod(dm, g)] !== '比劫');
  const mu = '辰戌丑未'.includes(mz);
  if (GROUP[g0] === '比劫' && !(mu && o)) { base = { gan: hide[0], god: g0 }; how = 'lu'; }
  else if (GROUP[g0] !== '比劫' && touOf(hide[0])) { base = { gan: hide[0], god: g0, at: touOf(hide[0]).p }; how = 'tou0'; }
  else if (o && mu) { base = { gan: o, god: tenGod(dm, o), at: touOf(o).p }; how = 'touOther'; }
  else { base = { gan: hide[0], god: g0 }; how = 'notou'; }
  const name = GEJU_NAME(dm, base.god, mz), ren = isRen(dm, mz);
  // 命盤裡見到的十神：天干透出，或地支本氣（月令本身就是格，不另算）
  const seen = new Set([...stems.map((s) => s.god), ...c.pillars.filter((p) => p.key !== 'month').map((p) => tenGod(dm, HIDE[p.zhi][0]))]);
  const tou = new Set(stems.map((s) => s.god));
  const has = (x) => (GROUP[x] ? seen.has(x) : [...seen].some((g) => GROUP[g] === x));
  const touHas = (x) => (GROUP[x] ? tou.has(x) : [...tou].some((g) => GROUP[g] === x));
  const ok = [], bad = [], save = [], care = [];
  const brk = (why, rescue) => { if (rescue) save.push([why, rescue]); else bad.push(why); };
  // 合去：天干的十神 x 全都被別的天干（或日主）五合絆住，就鬧不起來
  const bound = (x) => {
    const xs = stems.filter((t) => t.god === x || GROUP[t.god] === x);
    const by = xs.map((t) => (pairIn(GAN_HE, t.gan, dm) ? { gan: `日主${dm}`, t } : (() => { const q = stems.find((k) => k !== t && pairIn(GAN_HE, k.gan, t.gan)); return q ? { gan: q.gan, t } : null; })()));
    return xs.length && by.every(Boolean) ? `有${by[0].gan}合住${by[0].t.gan}` : null;
  };
  const strong = c.strength === 'strong', weak = c.strength === 'weak';
  let use = null; // 祿刃格另外取的用神
  switch (base.god) {
    case '正官':
      if (has('財')) ok.push('官有財生'); if (has('印')) ok.push('官有印護');
      if (touHas('傷官')) brk('傷官見官', bound('傷官') || (has('印') ? '有印制住傷官' : null));
      if (touHas('七殺')) brk('官殺混雜', bound('七殺') || (touHas('食神') ? '有食神制殺、留官' : null));
      break;
    case '正財': case '偏財':
      if (has('正官')) ok.push('財旺生官'); if (has('食傷') && !weak) ok.push('食傷生財，身也擔得起');
      if (touHas('比劫')) brk('比劫奪財', bound('比劫') || (has('官殺') ? '有官殺制住比劫' : has('食傷') ? '有食傷把比劫的力量轉成財' : null));
      if (touHas('七殺') && !touHas('正官')) brk('財生七殺', bound('七殺') || (touHas('食神') ? '有食神制殺' : has('印') ? '有印化殺' : null));
      break;
    case '正印': case '偏印':
      if (has('官殺')) ok.push('官殺生印'); if (strong && has('食傷')) ok.push('印重身強，食傷吐秀');
      if (touHas('財')) brk('貪財壞印', bound('財') || (has('比劫') ? '有比劫護印' : null));
      break;
    case '食神':
      if (has('財')) ok.push('食神生財'); if (has('七殺')) ok.push('食神制殺');
      if (touHas('偏印')) brk('梟神奪食', bound('偏印') || (has('財') ? '有財制住偏印' : null));
      break;
    case '傷官':
      if (has('財')) ok.push('傷官生財'); if (has('印') && !strong) ok.push('傷官佩印'); if (has('七殺') && strong) ok.push('傷官駕殺');
      if (touHas('正官')) brk('傷官見官', bound('傷官') || bound('正官') || (has('印') ? '有印制傷護官' : has('財') ? '有財把傷官的力量轉向' : null));
      break;
    case '七殺':
      if (has('食神') || has('傷官')) ok.push('殺有食傷制'); if (has('印')) ok.push('殺印相生');
      if (!has('食傷') && !has('印')) brk('七殺無制', null);
      else if (touHas('財') && !touHas('食神') && !has('印')) brk('財生七殺', bound('七殺'));
      break;
    case '劫財':
      if (has('官殺')) ok.push(ren ? '刃有官殺制' : '月劫透官殺'); else brk(ren ? '刃無官殺制' : '月劫無官殺', null);
      if (touHas('傷官') && touHas('正官')) brk('傷官見官', bound('傷官') || bound('正官') || (has('印') ? '有印制傷' : null));
      break;
    case '比肩': {
      use = ['正官', '偏財', '正財', '七殺', '食神', '傷官'].find((g) => tou.has(g)) || null;
      if (!use) brk('天干沒有透出財、官、殺、食傷可用', null);
      else if (use === '正官') { ok.push('祿格透官'); if (touHas('傷官')) brk('傷官見官', bound('傷官') || bound('正官') || (has('印') ? '有印制傷' : null)); }
      else if (GROUP[use] === '財') { ok.push(has('食傷') || has('正官') ? '祿格透財，有食傷或官相配' : '祿格透財'); if (touHas('劫財')) brk('比劫奪財', bound('比劫') || (has('官殺') ? '有官殺制劫' : null)); }
      else if (use === '七殺') { if (has('食傷') || has('印')) ok.push('祿格透殺，有制有化'); else brk('七殺無制', null); }
      else ok.push('祿格透食傷，才華有出口');
      break;
    }
    default: break;
  }
  // 月令被沖
  const rel = natalRelations(c);
  if (rel.some((r) => r.kind === 'chong' && (r.a.key === 'month' || r.b.key === 'month'))) {
    const he = rel.some((r) => (r.kind === 'he' && (r.a.key === 'month' || r.b.key === 'month')) || ((r.kind === 'sanhe' || r.kind === 'banhe') && r.ps.some((p) => p.key === 'month')));
    care.push(he ? 'chongHe' : 'chong');
  }
  const status = bad.length ? 'po' : save.length ? 'save' : ok.length ? 'cheng' : 'plain';
  const rule = GEJU_RULE[base.god];
  const xiang = rule.kind === 'lu' && use ? [use] : rule.xiang;
  const PO = { 正官: ['傷官', '七殺'], 正財: ['比劫', '七殺'], 偏財: ['比劫', '七殺'], 正印: ['財'], 偏印: ['財'], 食神: ['偏印'], 傷官: ['正官'], 七殺: ['財'], 劫財: ['食傷'], 比肩: !use ? [] : use === '正官' ? ['傷官'] : GROUP[use] === '財' ? ['比劫'] : use === '七殺' ? ['財'] : ['偏印'] }[base.god];
  const RES = { 正官: { 傷官: ['印'], 七殺: ['食神'] }, 正財: { 比劫: ['官殺', '食傷'], 七殺: ['食神', '印'] }, 正印: { 財: ['比劫'] }, 食神: { 偏印: ['財'] }, 傷官: { 正官: ['印', '財'] }, 七殺: { 財: ['食傷', '印'] }, 劫財: { 食傷: ['印'] }, 比肩: { 傷官: ['印'], 比劫: ['官殺'], 財: ['食傷', '印'], 偏印: ['財'] } };
  RES.偏財 = RES.正財; RES.偏印 = RES.正印;
  return { name, base, how, hide, kind: rule.kind, use, xiang, po: PO, rescueFor: RES[base.god], ok, bad, save, care, status, has, touHas };
}
/** 流年、大運對格局的影響，寫成句子。who = 今年／這十年 */
export function gejuFlowText(c, gz, T, who) {
  if (c.special) return [];
  const ga = c.gejuA, out = [];
  const half = who === '這十年' ? { 天干: '（偏前五年）', 地支: '（偏後五年）' } : { 天干: '（上半年）', 地支: '（下半年）' };
  const src = (f) => f.items.map((x) => `${x.at}${x.ch}的${x.god}${f.items.length > 1 ? half[x.at] : ''}`).join('、') + (f.items.length === 1 ? half[f.items[0].at] : '');
  for (const f of gejuFlow(c, ga, gz)) {
    if (f.kind === 'po') {
      const res = rescueOf(ga, f);
      out.push(fillT(T.po, { gods: src(f), geju: ga.name, who }) + (res.length ? fillT(T.rescueYes, { s: res.join('、') }) : fillT(T.rescueNo, { who })));
    }
    if (f.kind === 'xiang') out.push(fillT(T.xiang, { gods: src(f), geju: ga.name, who }));
    if (f.kind === 'chong') out.push(fillT(T.chong, { z: gz[1], mz: c.pillars[1].zhi, who }));
  }
  return out;
}
/** 大運對格局的影響，只取結論：po 受衝擊沒有化解、saved 有化解、xiang 比較能發揮 */
export function gejuFlowState(c, gz) {
  if (c.special) return null;
  const ga = c.gejuA, F = gejuFlow(c, ga, gz);
  const po = F.find((f) => f.kind === 'po');
  if (po) { const res = rescueOf(ga, po); return { k: res.length ? 'saved' : 'po', res }; }
  return F.some((f) => f.kind === 'xiang') ? { k: 'xiang', res: [] } : null;
}
const rescueOf = (ga, f) => [...new Set(f.gods.flatMap((g) => (ga.rescueFor?.[g] || ga.rescueFor?.[GROUP[g]] || [])))].filter((x) => ga.has(x));
export function gejuFlow(c, ga, gz) {
  const g = [tenGod(c.dm, gz[0]), tenGod(c.dm, HIDE[gz[1]][0])];
  const inList = (list, god) => list.some((x) => x === god || GROUP[god] === x);
  const out = [];
  const it = g.map((god, i) => ({ god, at: i ? '地支' : '天干', ch: gz[i] }));
  const po = it.filter((x) => inList(ga.po, x.god)), xs = it.filter((x) => inList(ga.xiang, x.god) && !inList(ga.po, x.god));
  if (po.length) out.push({ kind: 'po', gods: [...new Set(po.map((x) => x.god))], items: po });
  if (xs.length) out.push({ kind: 'xiang', gods: [...new Set(xs.map((x) => x.god))], items: xs });
  if (pairIn(CHONG, gz[1], c.pillars[1].zhi)) out.push({ kind: 'chong' });
  return out;
}
