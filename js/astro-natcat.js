// 星座本命的六類：綜合整張星盤來寫，不是把資料一條條列出來。
// 每一類看：這一類的宮位（宮頭星座、宮裡的行星、宮主星落在哪、力量強弱），
// 跟這一類有關的行星（星座元素、入廟落陷、相位）。每個訊號有順或要經營的方向，
// 加總後先寫結論，再寫依據；順和難的訊號都明顯時，寫清楚兩者怎麼並存。
import { SIGNS, signOf, elementOf, ZH, natalSummary } from './astro.js';

// 現代守護星（跟宮主星段落一致）
export const RULER = ['Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury', 'Venus', 'Pluto', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const DOM = { Sun: [4], Moon: [3], Mercury: [2, 5], Venus: [1, 6], Mars: [0, 7], Jupiter: [8, 11], Saturn: [9, 10], Uranus: [10], Neptune: [11], Pluto: [7] };
const EXA = { Sun: 0, Moon: 1, Mercury: 5, Venus: 11, Mars: 9, Jupiter: 3, Saturn: 6 };
const OUTERS = ['Uranus', 'Neptune', 'Pluto'];
const ANGLES = ['ASC', 'MC'];
/** 入廟、入旺、落陷、失勢（天王、海王、冥王只看入廟） */
export function dignity(key, lon) {
  const s = signOf(lon);
  if (DOM[key]?.includes(s)) return 'dom';
  if (EXA[key] === s) return 'exa';
  if (OUTERS.includes(key)) return null;
  if (DOM[key]?.some((x) => (x + 6) % 12 === s)) return 'det';
  if (EXA[key] !== undefined && (EXA[key] + 6) % 12 === s) return 'fal';
  return null;
}
const DIG_W = { dom: 1, exa: 1, det: -1, fal: -1 };
// 行星在宮裡的方向：吉星加、凶星減
const IN_W = { Jupiter: 2, Venus: 1.5, Sun: 0.5, Moon: 0, Mercury: 0, Mars: -0.5, Saturn: -1.5, Uranus: -0.5, Neptune: -0.5, Pluto: -1 };
const NAME = { ...ZH, ASC: '上升', MC: '天頂' };
const COMPAT = { 火: ['火', '風'], 風: ['火', '風'], 土: ['土', '水'], 水: ['土', '水'] };

const CATS = {
  感情: { houses: [5, 7], main: 7, keys: ['Venus', 'Mars'], noHouse: ['Venus', 'Mars'] },
  工作: { houses: [10], main: 10, keys: ['MC', 'Saturn'], noHouse: ['Sun', 'Saturn'] },
  財務: { houses: [2, 8], main: 2, keys: ['Jupiter', 'Venus'], noHouse: ['Jupiter', 'Venus'] },
  人際: { houses: [11, 3], main: 11, keys: ['Mercury'], noHouse: ['Mercury'] },
  健康: { houses: [6], main: 6, keys: ['Mars', 'Moon'], noHouse: ['Mars'] },
  自我: { houses: [1, 4, 9, 12], main: 1, keys: ['Sun', 'Moon', 'ASC'], noHouse: ['Sun', 'Moon'] },
};
export const NATAL_CATS = Object.keys(CATS);

/** 相位的方向：看另一顆星的性質 */
function aspW(name, other) {
  if (name === '六合' || name === '三分') return other === 'Jupiter' || other === 'Venus' ? 1.5 : 1;
  if (name === '合') return ({ Jupiter: 1.5, Venus: 1.5, Saturn: -1.5, Pluto: -1.5, Mars: -0.5, Uranus: -0.5, Neptune: -0.5 })[other] ?? 0;
  return ({ Saturn: -1.5, Pluto: -1.5, Jupiter: -0.5, Venus: -0.5 })[other] ?? -1;
}
const aspKind = (name, other) => (name === '合' ? (other === 'Jupiter' || other === 'Venus' ? 'soft' : other === 'Saturn' ? 'hard' : 'conj') : name === '六合' || name === '三分' ? 'soft' : 'hard');

const DIG_NAME = { dom: '入廟', exa: '入旺', det: '落陷', fal: '失勢' };
// 同一組相位、同一顆星的入廟落陷只寫一次：先算的類別先拿（自我、感情最優先），畫面照原本順序
const PRIORITY = ['自我', '感情', '工作', '人際', '財務', '健康'];
const CONJ_AS = { Sun: 'soft', Moon: 'soft', Mercury: 'soft', Venus: 'soft', Jupiter: 'soft', ASC: 'soft', MC: 'soft', Mars: 'hard', Saturn: 'hard', Uranus: 'hard', Neptune: 'hard', Pluto: 'hard' };

/**
 * 回傳六類：[{ key, by, paras, single?, partner?, houses, main }]
 * houses 是這一類的宮位細節（宮頭、宮裡的行星），給畫面收合區用。
 */
export function natalCats(n, t, at) {
  const T = t.nc;
  const hasH = !!n.cusps;
  const bodies = n.bodies.filter((b) => b.key !== 'Moon' || n.hasTime);
  const body = (k) => (k === 'ASC' ? (n.asc !== null ? { key: 'ASC', lon: n.asc } : null) : k === 'MC' ? (n.mc !== null ? { key: 'MC', lon: n.mc } : null) : bodies.find((b) => b.key === k));
  const aspects = natalSummary(n).aspects;
  const sign = (lon) => SIGNS[signOf(lon)];
  const el = (k) => { const b = body(k); return b ? elementOf(b.lon) : null; };
  const takenAsp = new Set();

  // 第一階段：每類找出訊號（文字晚點組，才知道哪一次是畫面上第一次出現）
  const res = {};
  for (const cat of PRIORITY) {
    const C = CATS[cat];
    const keys = (hasH ? C.keys : C.noHouse).filter((k) => body(k));
    const sig = [], style = [], items = [];
    const add = (w, label) => { if (w) sig.push({ w, label }); };

    // 1. 風格：這一類的主軸用元素描述
    if (cat === '感情') {
      if (el('Venus')) style.push(at.cat.venusSign[el('Venus')].t);
      if (el('Mars')) style.push(T.style.marsLove[el('Mars')]);
    } else if (cat === '工作') {
      if (hasH && n.mc !== null) style.push(T.style.mc[el('MC')].replace('{sign}', sign(n.mc)));
      else style.push(T.style.workSun[el('Sun')]);
    } else if (cat === '財務') {
      if (hasH) style.push(T.style.money[elementOf(n.cusps[1])].replace('{sign}', sign(n.cusps[1])));
      else style.push(T.style.venusMoney[el('Venus')]);
    } else if (cat === '人際') style.push(T.style.talk[el('Mercury')]);
    else if (cat === '健康') {
      style.push(T.style.energy[el('Mars')]);
      if (hasH) style.push(T.style.routine[elementOf(n.cusps[5])].replace('{sign}', sign(n.cusps[5])));
    } else if (cat === '自我') {
      const a = el('Sun'), b = el('Moon'), c = n.asc !== null ? elementOf(n.asc) : null;
      if (!b) style.push(T.style.selfSun[a]);
      if (b && c && a === b && b === c) { style.push(T.style.selfSame.replace('{el}', a)); add(1, '太陽、月亮、上升同元素'); }
      else {
        if (b) { const ok = COMPAT[a].includes(b); style.push(T.style[a === b ? 'sunMoonSame' : ok ? 'sunMoonOk' : 'sunMoonBad'].replace('{a}', a).replace('{b}', b)); add(ok ? 0.5 : -1, `太陽${a}象、月亮${b}象`); }
        if (c) { const ok = COMPAT[a].includes(c); style.push(T.style[ok ? 'ascOk' : 'ascBad'].replace('{c}', c)); add(ok ? 0 : -0.5, `上升${c}象`); }
      }
    }
    // 主要行星的入廟落陷
    const digs = [];
    for (const k of keys) {
      if (k === 'ASC' || k === 'MC') continue;
      const d = dignity(k, body(k).lon);
      if (!d) continue;
      add(DIG_W[d], `${NAME[k]}${DIG_NAME[d]}`);
      digs.push({ k, d });
    }

    // 2. 宮位：先寫其他宮裡的行星，主要宮位（含宮主星）放最後
    const houses = [], house = [];
    let ruler = null;
    if (hasH) {
      for (const hn of [...C.houses.filter((x) => x !== C.main), C.main]) {
        const inside = bodies.filter((b) => b.house === hn);
        inside.forEach((b, i) => {
          const x = T.inHouse[b.key].replace('{P}', b.zh).replace('{h}', hn).replace('{d}', t.domain[hn]);
          house.push(i ? x.replace(/^.+?）：/, `${b.zh}也在這一宮：`) : x);
          add(IN_W[b.key], `${b.zh}在第 ${hn} 宮`);
        });
        if (hn === C.main && !inside.length) house.push(T.empty.replace('{h}', hn));
      }
      for (const hn of C.houses) houses.push({ n: hn, cusp: n.cusps[hn - 1], inside: bodies.filter((b) => b.house === hn).map((b) => b.zh) });
      const hn = C.main, cusp = n.cusps[hn - 1], rk = RULER[signOf(cusp)], rb = bodies.find((b) => b.key === rk);
      if (rb?.house) {
        const R = t.ruler;
        const s = (rb.house === hn ? T.rulerSelf.replace(/\{h\}/g, hn).replace('{subj}', R.subj[hn]) : T.ruler.replace('{h}', hn).replace('{x}', rb.house).replace('{subj}', R.subj[hn]).replace('{via}', R.via[rb.house]))
          .replace(/\{P\}/g, rb.zh).replace('{sign}', sign(cusp)).replace('{cr}', hn === 1 ? T.chartRuler : '');
        ruler = { text: s, k: rk, d: null };
        if (rb.house === hn) add(0.5, `宮主星${rb.zh}在本宮`);
        if (!keys.includes(rk)) {
          const d = dignity(rk, rb.lon);
          if (d) { add(DIG_W[d], `宮主星${rb.zh}${DIG_NAME[d]}`); ruler.d = d; }
        }
      }
    }

    // 3. 相位：先看這一類的主要行星，再看宮主星，取最緊的三組；別的類別寫過的不重寫
    const both = (a) => keys.includes(a.a) && keys.includes(a.b);
    const prim = aspects.filter((a) => keys.includes(a.a) || keys.includes(a.b)).sort((x, y) => both(y) - both(x));
    const rk = ruler && !keys.includes(ruler.k) ? ruler.k : null;
    const sec = rk ? aspects.filter((a) => (a.a === rk || a.b === rk) && !prim.includes(a)) : [];
    const asps = [], flav = new Set();
    for (const a of [...prim, ...sec]) {
      if (asps.length >= 3) break;
      const id = [a.a, a.b].sort().join('-');
      if (takenAsp.has(id)) continue;
      const [k, o] = [a.a, a.b].includes(rk) && !keys.includes(a.a) && !keys.includes(a.b) ? (a.a === rk ? [a.a, a.b] : [a.b, a.a]) : keys.includes(a.a) ? [a.a, a.b] : [a.b, a.a];
      // 另一端是上升、天頂時，用這一端行星的性質來寫
      const f = ANGLES.includes(o) && !ANGLES.includes(k) ? k : o;
      const kind = aspKind(a.name, f), fk = `${f}-${kind === 'conj' ? CONJ_AS[f] : kind}`;
      if (flav.has(fk)) continue; // 同一類裡同樣的意思不寫兩次
      flav.add(fk); takenAsp.add(id);
      asps.push({ k, o, f, name: a.name });
      add(aspW(a.name, f), `${NAME[k]}${a.name}${NAME[o]}`);
    }
    res[cat] = { C, keys, sig, style, digs, house, houses, ruler, asps };
  }

  // 第二階段：照畫面順序組文字
  const glossed = new Set(), digSaid = new Map();
  const digText = (k, d, lon) => {
    const said = digSaid.get(k) || 0; digSaid.set(k, said + 1);
    if (said > 1) return ''; // 第三次以後不再寫，分數照算
    if (said) return T.digShort[d].replace('{P}', NAME[k]).replace('{sign}', sign(lon)) + '。'; return T.dig[d].replace(/\{P\}/g, NAME[k]).replace('{sign}', sign(lon));
  };
  return NATAL_CATS.map((cat) => {
    const R = res[cat], C = R.C;
    const style = [...R.style, ...R.digs.map(({ k, d }) => digText(k, d, body(k).lon))];
    const house = [...R.house];
    if (R.ruler) house.push(R.ruler.text + (R.ruler.d ? digText(R.ruler.k, R.ruler.d, body(R.ruler.k).lon) : ''));
    const asp = R.asps.map(({ k, o, f, name }) => {
      const g = glossed.has(name) ? '' : `（${T.aspGloss[name]}）`; glossed.add(name);
      const kind = aspKind(name, f), own = T.catAsp[cat];
      const tpl = own ? own[kind === 'conj' ? CONJ_AS[f] : kind][f] : (T.asp[kind][f] || T.asp[CONJ_AS[f]][f]).replace('{s}', T.subj[cat]);
      return `${NAME[k]}${name}${NAME[o]}${g}：${tpl}。`;
    });
    const pos = R.sig.filter((x) => x.w > 0).reduce((a, x) => a + x.w, 0);
    const neg = -R.sig.filter((x) => x.w < 0).reduce((a, x) => a + x.w, 0);
    const tone = pos >= 2.5 && neg >= 2.5 && Math.abs(pos - neg) < 2.5 ? 'mixed' : pos - neg >= 1.5 && pos >= 2 ? 'good' : neg - pos >= 1.5 && neg >= 2 ? 'hard' : 'plain';
    const paras = [T.end[cat][tone] + style.join('')];
    if (house.length) paras.push(house.join(''));
    if (asp.length) paras.push(asp.join(''));
    const top = (arr) => arr.sort((x, y) => Math.abs(y.w) - Math.abs(x.w))[0].label;
    if (tone === 'mixed') paras.push(T.both[cat].replace('{pos}', top(R.sig.filter((x) => x.w > 0))).replace('{neg}', top(R.sig.filter((x) => x.w < 0))));
    // 結論偏一邊、另一邊也不小時，說清楚怎麼並存
    else if (tone === 'good' && neg >= 1.5) paras.push(T.goodBut[cat].replace('{x}', top(R.sig.filter((x) => x.w < 0))));
    else if (tone === 'hard' && pos >= 1.5) paras.push(T.hardBut[cat].replace('{x}', top(R.sig.filter((x) => x.w > 0))));
    const out = { key: cat, by: cat === '自我' && !n.hasTime ? T.byNoTimeSelf : (hasH ? T.by : T.byNoHouse)[cat], paras, houses: R.houses, main: hasH ? C.main : null };
    if (cat === '感情') {
      // 單身、有伴：看最影響金星和第 7 宮的土星、外行星或木星，沒有就看金星元素
      const hit = ['Saturn', 'Pluto', 'Uranus', 'Neptune', 'Jupiter'].find((p) => aspects.some((a) => (a.a === 'Venus' && a.b === p) || (a.b === 'Venus' && a.a === p)) || bodies.some((b) => b.key === p && b.house === 7));
      const tl = hit ? T.tails[hit] : at.cat.venusSign[el('Venus')];
      Object.assign(out, { single: tl.s, partner: tl.p });
    }
    return out;
  });
}
