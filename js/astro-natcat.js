// 星座本命的六類：綜合整張星盤來寫，不是把資料一條條列出來。
// 每一類看：這一類的宮位（宮頭星座、宮裡的行星、宮主星落在哪、力量強弱），
// 跟這一類有關的行星（星座元素、入廟落陷、相位）。每個訊號有順或要經營的方向，
// 加總後先寫結論和它來自哪幾個訊號，再寫各訊號的細節。
// 每組相位只在最相關的類別細寫（牽涉金星先給感情、牽涉天頂先給工作…），
// 其他有關的類別簡短帶過，結論也把它算進去。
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

// lead：這一類最主要的星，相位優先給這一類
const CATS = {
  感情: { houses: [5, 7], main: 7, keys: ['Venus', 'Mars'], noHouse: ['Venus', 'Mars'], lead: ['Venus', 'Mars'] },
  工作: { houses: [10], main: 10, keys: ['MC', 'Saturn'], noHouse: ['Sun', 'Saturn'], lead: ['MC'] },
  財務: { houses: [2, 8], main: 2, keys: ['Jupiter', 'Venus'], noHouse: ['Jupiter', 'Venus'], lead: ['Jupiter'] },
  人際: { houses: [11, 3], main: 11, keys: ['Mercury'], noHouse: ['Mercury'], lead: ['Mercury'] },
  健康: { houses: [6], main: 6, keys: ['Mars', 'Moon'], noHouse: ['Mars'], lead: ['Mars'] },
  自我: { houses: [1, 4, 9, 12], main: 1, keys: ['Sun', 'Moon', 'ASC'], noHouse: ['Sun', 'Moon'], lead: ['Sun', 'ASC'] },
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
// 同分時先給的類別；畫面照 NATAL_CATS 的順序
const PRIORITY = ['自我', '感情', '工作', '人際', '財務', '健康'];
const CONJ_AS = { Sun: 'soft', Moon: 'soft', Mercury: 'soft', Venus: 'soft', Jupiter: 'soft', ASC: 'soft', MC: 'soft', Mars: 'hard', Saturn: 'hard', Uranus: 'hard', Neptune: 'hard', Pluto: 'hard' };
const aspId = (a) => [a.a, a.b].sort().join('-') + a.name;
// 相位的寫法：關係較強的星寫前面
const labelOf = (a, r = {}) => ((r[a.a] || 0) >= (r[a.b] || 0) ? `${NAME[a.a]}${a.name}${NAME[a.b]}` : `${NAME[a.b]}${a.name}${NAME[a.a]}`);
const joinL = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join('、') + '和' + xs.at(-1));

/**
 * 回傳六類：[{ key, by, paras, single?, partner?, houses, main }]
 * houses 是這一類的宮位細節（宮頭、宮裡的行星），給畫面收合區用。
 */
export function natalCats(n, t, at) {
  const T = t.nc;
  const hasH = !!n.cusps;
  const bodies = n.bodies.filter((b) => b.key !== 'Moon' || n.hasTime);
  const body = (k) => (k === 'ASC' ? (n.asc !== null ? { key: 'ASC', lon: n.asc } : null) : k === 'MC' ? (n.mc !== null ? { key: 'MC', lon: n.mc } : null) : bodies.find((b) => b.key === k));
  const aspects = natalSummary(n).aspects.filter((a) => body(a.a) && body(a.b));
  const sign = (lon) => SIGNS[signOf(lon)];
  const el = (k) => { const b = body(k); return b ? elementOf(b.lon) : null; };

  // 每類的關係：主要的星 3、其他主要行星 2、主要宮位的宮主星 1.5、其他宮位的宮主星 1
  const rel = {};
  for (const cat of NATAL_CATS) {
    const C = CATS[cat], r = {};
    const keys = (hasH ? C.keys : C.noHouse).filter((k) => body(k));
    if (hasH) C.houses.forEach((h) => { const k = RULER[signOf(n.cusps[h - 1])]; r[k] = Math.max(r[k] || 0, h === C.main ? 1.5 : 1); });
    for (const k of keys) r[k] = Math.max(r[k] || 0, C.lead.includes(k) || (!hasH && k === C.noHouse[0]) ? (ANGLES.includes(k) ? 3.5 : 3) : 2);
    rel[cat] = { keys, r };
  }
  // 每組相位的主場：關係最強的類別；同分時給目前細寫較少的類別，再照 PRIORITY
  const home = {}, homeN = Object.fromEntries(NATAL_CATS.map((c) => [c, 0]));
  for (const a of aspects) {
    let best = null, bs = 0;
    for (const cat of PRIORITY) {
      const r = rel[cat].r, x = Math.max(r[a.a] || 0, r[a.b] || 0) + (r[a.a] && r[a.b] ? 0.5 : 0);
      if (x > bs || (x === bs && x > 0 && homeN[cat] < homeN[best])) { best = cat; bs = x; }
    }
    if (best && bs >= 2) { home[aspId(a)] = best; homeN[best]++; }
  }

  // 第一階段：每類找出訊號（文字晚點組，才知道哪一次是畫面上第一次出現）
  const res = {};
  for (const cat of NATAL_CATS) {
    const C = CATS[cat], { keys, r } = rel[cat];
    const sig = [], style = [];
    const add = (w, label) => { if (w) sig.push({ w, label }); };

    // 1. 風格：這一類的主軸用元素描述
    if (cat === '感情') {
      if (el('Venus')) style.push(at.cat.venusSign[el('Venus')].t);
      if (el('Mars')) style.push(T.style.marsLove[el('Mars')]);
    } else if (cat === '工作') {
      if (hasH && n.mc !== null) style.push(T.style.mc[el('MC')].replace('{sign}', sign(n.mc)));
      else style.push(T.style.workSun[el('Sun')]);
    } else if (cat === '財務') {
      // 第 2 宮宮頭寫在「宮位」，這裡看金星
      style.push(T.style.venusMoney[el('Venus')]);
    } else if (cat === '人際') style.push(T.style.talk[el('Mercury')]);
    else if (cat === '健康') {
      style.push(T.style.energy[el('Mars')]); // 第 6 宮宮頭寫在「宮位」
    } else if (cat === '自我') {
      const a = el('Sun'), b = el('Moon'), c = n.asc !== null ? elementOf(n.asc) : null;
      if (!b) style.push(T.style.selfSun[a]);
      if (b && c && a === b && b === c) { style.push(T.style.selfSame.replace('{el}', a)); add(1, '太陽、月亮、上升同元素'); }
      else {
        if (b) { const ok = COMPAT[a].includes(b); style.push(T.style[a === b ? 'sunMoonSame' : ok ? 'sunMoonOk' : 'sunMoonBad'].replace('{a}', a).replace('{b}', b)); add(ok ? 0.5 : -1, `太陽${a}象、月亮${b}象`); }
        if (c) { const ok = COMPAT[a].includes(c); style.push(T.style[ok ? 'ascOk' : 'ascBad'].replace('{c}', c)); add(ok ? 0 : -0.5, `上升${c}象`); }
      }
    }
    // 主要行星（和主要宮位的宮主星）的入廟落陷
    const digs = [];
    const digOf = (k, pre = '') => {
      if (k === 'ASC' || k === 'MC' || digs.some((x) => x.k === k)) return;
      const d = dignity(k, body(k).lon);
      if (!d) return;
      add(DIG_W[d], `${pre}${NAME[k]}${DIG_NAME[d]}`);
      digs.push({ k, d });
    };
    keys.forEach((k) => digOf(k));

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
        if (hn === C.main && !inside.length) house.push({ empty: hn }); // 整頁只解釋一次
      }
      for (const hn of C.houses) houses.push({ n: hn, cusp: n.cusps[hn - 1], inside: bodies.filter((b) => b.house === hn).map((b) => b.zh), keys: bodies.filter((b) => b.house === hn).map((b) => b.key) });
      const hn = C.main, cusp = n.cusps[hn - 1], rk = RULER[signOf(cusp)], rb = bodies.find((b) => b.key === rk);
      if (rb?.house) {
        const R = t.ruler;
        const s = (rb.house === hn ? T.rulerSelf.replace(/\{h\}/g, hn).replace('{subj}', R.subj[hn]) : T.ruler.replace('{h}', hn).replace('{x}', rb.house).replace('{subj}', R.subj[hn]).replace('{via}', R.via[rb.house]))
          .replace(/\{P\}/g, rb.zh).replace('{sign}', sign(cusp)).replace('{cr}', hn === 1 ? T.chartRuler : '');
        ruler = { text: s, k: rk, rb, hn };
        if (rb.house === hn) add(0.5, `宮主星${rb.zh}在本宮`);
        digOf(rk, '宮主星');
      }
    }

    // 3. 相位：主場在這一類的全部寫到（最緊的一組和影響最大的細寫，最多三組，其餘合成一句），
    //    別類主場、但跟這一類有關的，最緊的一組和影響大的簡短帶過（最多兩組）；結論只算寫出來的
    const mine = aspects.filter((a) => r[a.a] || r[a.b]);
    const homeA = [], other = [], all = [];
    for (const a of mine) {
      const [k, o] = (r[a.a] || 0) >= (r[a.b] || 0) ? [a.a, a.b] : [a.b, a.a];
      // 另一端是上升、天頂時，用這一端行星的性質來寫
      const f = ANGLES.includes(o) && !ANGLES.includes(k) ? k : o;
      const kind = aspKind(a.name, f), x = { k, o, f, name: a.name, w: aspW(a.name, f), fk: `${f}-${kind === 'conj' ? CONJ_AS[f] : kind}`, label: labelOf(a, r) };
      if (home[aspId(a)] === cat) { homeA.push(x); all.push(x); } else if ((r[k] || 0) >= 2) { other.push(x); all.push(x); }
    }
    const full = [], more = [], brief = [], flav = new Set();
    // 最緊的一組一定細寫，接著照影響大小
    for (const x of [homeA[0], ...homeA.slice(1).sort((p, q) => Math.abs(q.w) - Math.abs(p.w))].filter(Boolean)) {
      if (full.length < 3 && !flav.has(x.fk)) { flav.add(x.fk); full.push(x); } else if (x.w) more.push(x);
      add(x.w, x.label);
    }
    const first = all.find((x) => (r[x.k] || 0) >= 2); // 牽涉這一類主要行星、最緊的一組
    other.forEach((x) => {
      if (x === first || (brief.length < 2 && Math.abs(x.w) >= 1.5 && !flav.has(x.fk))) { flav.add(x.fk); brief.push(x); add(x.w * 0.75, x.label); }
    });
    res[cat] = { C, keys, sig, style, digs, house, houses, ruler, full, more, brief };
  }

  // 第二階段：照畫面順序組文字
  const glossed = new Set(), digSaid = new Map(), digTypeSaid = new Map();
  let moreN = 0;
  const digDone = new Set();
  // 宮位的綜合說法：每類一句，點出主要宮位的宮頭、宮裡的行星和宮主星（細節在「宮位」一區）
  const HL = T.hl, hlN = { open: 0, pos: 0, neg: 0, mid: 0, r: 0 };
  const houseLine = (cat, R) => {
    if (!hasH) return '';
    const C = R.C, nn = HL.noun[cat], parts = [];
    const hn = C.main, cusp = n.cusps[hn - 1];
    const onAngle = (hn === 1) || (hn === 10 && n.mc !== null && signOf(cusp) === signOf(n.mc));
    if (!onAngle && HL.m[cat]) parts.push(HL.cusp.replace('{h}', hn).replace('{d}', t.domain[hn]).replace('{sign}', sign(cusp)).replace('{m}', HL.m[cat][elementOf(cusp)]));
    const ins = [...R.houses].sort((a, b) => (a.n === hn ? -1 : b.n === hn ? 1 : 0)).flatMap((h) => h.keys.map((k, i) => ({ k, zh: h.inside[i], h: h.n })));
    if (ins.length) {
      const w = ins.reduce((a, x) => a + IN_W[x.k], 0), kind = w >= 1 ? 'pos' : w <= -1 ? 'neg' : 'mid';
      const hs = [...new Set(ins.map((x) => x.h))];
      const L = hs.map((h) => `${joinL(ins.filter((x) => x.h === h).map((x) => x.zh))}在第 ${h} 宮`).join('，'), arr = HL[`in${kind[0].toUpperCase()}${kind.slice(1)}`];
      parts.push(arr[hlN[kind]++ % arr.length].replace('{L}', L).replace('{n}', nn));
    }
    if (R.ruler) {
      const { rb } = R.ruler;
      parts.push(rb.house === hn ? HL.rSelf.replace('{P}', rb.zh).replace('{h}', hn).replace('{n}', nn)
        : HL.rOther[hlN.r++ % HL.rOther.length].replace('{P}', rb.zh).replace('{x}', rb.house).replace('{n}', nn).replace('{d}', (cat !== '感情' && HL.dom[rb.house]) || t.domain[rb.house]));
    }
    return parts.length ? HL.open[hlN.open++ % HL.open.length] + parts.join('；') + '。' : '';
  };
  const aspText = (cat, { f, name }) => {
    const kind = aspKind(name, f), own = T.catAsp[cat];
    return own ? own[kind === 'conj' ? CONJ_AS[f] : kind][f] : (T.asp[kind][f] || T.asp[CONJ_AS[f]][f]).replace('{s}', T.subj[cat]);
  };
  return NATAL_CATS.map((cat) => {
    const R = res[cat], C = R.C;
    // 入廟落陷：同一類同一種合成一句；整頁第一次出現的種類才解釋，同一顆星最多寫兩次
    const digTxt = [];
    for (const d of ['dom', 'exa', 'det', 'fal']) {
      const ps = R.digs.filter((x) => x.d === d && (digSaid.get(x.k) || 0) < 2);
      if (!ps.length) continue;
      ps.forEach((x) => digSaid.set(x.k, (digSaid.get(x.k) || 0) + 1));
      const L = ps.map((x) => `${NAME[x.k]}在${sign(body(x.k).lon)}座`).join('、'), all = ps.length > 1 ? '都' : '';
      // 行星段已經解釋過這些術語，這裡簡短帶過；輪流換說法，同一頁不寫出一模一樣的句子
      const nth = digTypeSaid.get(d) || 0; digTypeSaid.set(d, nth + 1);
      // 每種說法整頁只用一次（行星段已經寫過每顆星的入廟落陷，用完就不再寫）
      const pick = [...T.digShort[d].slice(nth % 3), ...T.digShort[d].slice(0, nth % 3)].find((x) => !digDone.has(x));
      if (pick) { digDone.add(pick); digTxt.push(pick.replace('{L}', L).replace('{all}', all)); }
    }
    const pos = R.sig.filter((x) => x.w > 0).reduce((a, x) => a + x.w, 0);
    const neg = -R.sig.filter((x) => x.w < 0).reduce((a, x) => a + x.w, 0);
    const tone = pos >= 2.5 && neg >= 2.5 && Math.abs(pos - neg) < 2.5 ? 'mixed' : pos - neg >= 1.5 && pos >= 2 ? 'good' : neg - pos >= 1.5 && neg >= 2 ? 'hard' : 'plain';
    const top = (s, m) => joinL(R.sig.filter((x) => s * x.w > 0).sort((x, y) => Math.abs(y.w) - Math.abs(x.w)).slice(0, m).map((x) => x.label));
    const style = [...R.style];
    // 結論：先說是哪一種，再說主要來自哪幾個訊號，最後把順和難接起來
    let lead;
    if (tone === 'plain') {
      lead = style.length ? T.plain[cat].replace('{x}', style.shift().replace(/。$/, '').replace('：', '，').replace(/，(工作上|感情上)/, '，')) : T.end[cat].plain;
    } else {
      lead = T.end[cat][tone];
      const W = T.why[cat];
      if (tone === 'good') lead += W.good.replace('{pos}', top(1, 2)) + (neg >= 1.5 ? W.goodBut.replace('{neg}', top(-1, 1)) + T.goodSo[cat] : '');
      else if (tone === 'hard') lead += W.hard.replace('{neg}', top(-1, 2)) + (pos >= 1.5 ? W.hardBut.replace('{pos}', top(1, 1)) + T.hardSo[cat] : '');
      else lead += W.mixed.replace('{pos}', top(1, 2)).replace('{neg}', top(-1, 2)) + T.so[cat];
    }
    const paras = [lead];
    const p2 = [...style, ...digTxt, houseLine(cat, R)].join('');
    if (p2) paras.push(p2);
    // 宮位細節寫在「宮位」一區，這裡只用一句綜合說法
    // 相位寫成一段：先寫跟結論同方向的，再用「不過／好在」接另一邊，別類主場的用「另外」帶過
    const asp = [];
    const sgn = tone === 'hard' ? -1 : 1;
    const ord = [...R.full.filter((x) => sgn * x.w >= 0), ...R.full.filter((x) => sgn * x.w < 0)];
    const g = (name) => { const s = glossed.has(name) ? '' : `（${T.aspGloss[name]}）`; glossed.add(name); return s; };
    ord.forEach((x, i) => {
      const turn = i > 0 && sgn * x.w < 0 && sgn * ord[i - 1].w >= 0;
      const con = i === 0 ? '' : turn ? (sgn > 0 ? '不過' : '好在') : ['同時', '加上'][(i - 1) % 2];
      let tx = aspText(cat, x);
      if (con && !turn) tx = tx.replace(/^(感情上|工作上|跟人往來時)(?!也)/, '$1也');
      asp.push(`${con}${x.label}${g(x.name)}，${tx}。`);
    });
    const tail = [];
    for (const s of [-1, 1]) {
      const xs = R.more.filter((x) => s * x.w > 0);
      if (xs.length) tail.push(T.more[s > 0 ? 'pos' : 'neg'][moreN++ % 3].replace('{L}', joinL(xs.map((x) => x.label + g(x.name)))));
    }
    R.brief.forEach((x) => {
      const s = aspText(cat, x).split('，')[0].replace(/^(感情上|工作上|跟人往來時)/, '');
      tail.push(T.brief.replace('{a}', x.label + g(x.name)).replace('{s}', T.briefSubj[cat]).replace('{x}', s));
    });
    // 前面已經有細寫的相位時，用「另外」接
    if (tail.length && asp.length) tail[0] = '另外，' + tail[0];
    asp.push(...tail);
    if (asp.length) paras.push(asp.join(''));
    const out = { key: cat, by: cat === '自我' && !n.hasTime ? T.byNoTimeSelf : (hasH ? T.by : T.byNoHouse)[cat], paras, tone, rel: rel[cat].r, houses: R.houses, main: hasH ? C.main : null };
    if (cat === '感情') {
      // 單身、有伴：看最影響金星和第 7 宮的土星、外行星或木星，沒有就看金星元素
      const hit = ['Saturn', 'Pluto', 'Uranus', 'Neptune', 'Jupiter'].find((p) => aspects.some((a) => (a.a === 'Venus' && a.b === p) || (a.b === 'Venus' && a.a === p)) || bodies.some((b) => b.key === p && b.house === 7));
      const tl = hit ? T.tails[hit] : at.cat.venusSign[el('Venus')];
      Object.assign(out, { single: tl.s, partner: tl.p });
    }
    return out;
  });
}

// 同一頁重複出現的連接詞輪流換，避免每段長得一樣
const rotate = (txt, words, k) => txt.replace(words[0], words[k % words.length]);
/** 宮位：每宮一段（宮頭、宮裡的行星、宮主星），不重複行星段已經寫過的落宮解讀 */
export function houseParas(n, t) {
  const H = t.houses, R = t.ruler;
  const GROUP_OF = { Sun: 'lum', Moon: 'lum', Venus: 'ben', Jupiter: 'ben', Mars: 'mal', Saturn: 'mal', Pluto: 'mal', Mercury: 'mer', Uranus: 'out', Neptune: 'out' };
  const bodies = n.bodies.filter((b) => b.key !== 'Moon' || n.hasTime);
  const rulerSeen = {};
  let open = 0, rk0 = 0, self = 0;
  const toneN = {}, viaSeen = new Set();
  return n.cusps.map((cusp, i) => {
    const hn = i + 1, inside = bodies.filter((b) => b.house === hn);
    const out = [];
    // 宮頭：第 1 宮就是上升，普拉西度制的第 10 宮就是天頂，上面已經寫過
    if (hn === 1) out.push(Math.abs(cusp - n.asc) < 0.01 ? H.asc : H.ascWhole);
    else if (hn === 10 && n.mc !== null && signOf(cusp) === signOf(n.mc) && Math.abs(cusp - n.mc) < 0.01) out.push(H.mc);
    else out.push(H.cusp[hn][elementOf(cusp)]);
    if (inside.length) {
      const g = new Set(inside.map((b) => GROUP_OF[b.key]));
      const tone = g.has('ben') && g.has('mal') ? 'mix' : g.has('ben') ? 'ben' : g.has('mal') ? 'mal' : g.has('lum') ? 'lum' : g.has('mer') && g.has('out') ? 'merOut' : g.has('mer') ? 'mer' : 'out';
      const L = inside.map((b) => b.zh).join('、');
      const tn = toneN[tone] = (toneN[tone] || 0) + 1, tl = H.tone[tone];
      out.push(H.open[open++ % H.open.length].replace('{L}', L) + (inside.length >= 3 ? H.stellium.replace('{n}', inside.length) : '') + '，' + tl[(tn - 1) % tl.length] + (g.has('lum') && tone !== 'lum' ? H.tone.lumTail : '') + '。');
    }
    const rk = RULER[signOf(cusp)], rb = n.bodies.find((b) => b.key === rk);
    if (rb?.house) {
      const P = ZH[rk] + (hn === 1 ? H.chartRuler : '');
      let x;
      if (rulerSeen[rk] && rulerSeen[rk] === rb.house) x = H.sameHome.replace('{P}', ZH[rk]).replace(/\{x\}/g, rb.house).replace('{subj}', R.subj[hn]);
      else if (rulerSeen[rk]) x = H.same.replace('{P}', ZH[rk]).replace('{subj}', R.subj[hn]).replace('{prev}', rulerSeen[rk]).replace('{x}', rb.house);
      else if (rb.house === hn) x = H.self[self++ % H.self.length].replace('{P}', P).replace('{subj}', R.subj[hn]);
      else if (viaSeen.has(rb.house)) x = H.viaAgain.replace('{P}', P).replace(/\{x\}/g, rb.house).replace('{subj}', R.subj[hn]).replace('{d}', t.domain[rb.house]);
      else x = H.ruler[rk0++ % H.ruler.length].replace('{P}', P).replace('{x}', rb.house).replace('{subj}', R.subj[hn]).replace('{via}', R.via[rb.house]);
      rulerSeen[rk] = rulerSeen[rk] || hn;
      if (rb.house !== hn) viaSeen.add(rb.house);
      out.push(x);
    }
    return { n: hn, cusp, inside: inside.map((b) => b.zh), text: out.join('') };
  });
}
/** 主要相位：每組一小段：兩顆星的關係、通常怎麼表現、順和要留意的一面 */
// 表現句多半省略主詞；接在關係句後面時補上「你」，開頭輪流換；本身已有主詞的不動
const HAS_SUBJ = /^(想要的|想法和|想做的事|自我和|表達和|想被愛|情緒和|想法和情緒|熱情和|感情中|擴張和|想要自由|交友圈|該穩定|一邊想|細節|現實和|力氣|信念和|靈感|感情能|心裡的自己|說的話|個人特質|家庭和|工作|喜歡的工作|事業是|事業有|職涯|學習和人脈|眼神和|外表和|氣質|親和力|情緒界線|情緒來得)/;
export function aspectParas(asp, t) {
  let r = 0, w = 0, g = 0, s = 0, u = 0;
  const subj = (x) => (HAS_SUBJ.test(x) ? x : (x.startsWith('生在') ? '你' : ['你', '通常你', '平常的你'][u++ % 3]) + x);
  return asp.map((a) => {
    const key = `${a.a}-${a.b}`, kind = a.name === '合' ? 'conj' : (a.name === '六合' || a.name === '三分') ? 'soft' : 'hard';
    const how = t.pair[key]?.[kind] || t.aspect[a.name].replace('{a}', t.keyword[a.a]).replace('{b}', t.keyword[a.b]);
    const parts = [];
    if (t.aspRel[key]) parts.push(rotate(t.aspRel[key], ['，這一組看', '，兩顆星放在一起，看的是', '，這組相位關係到'], r++));
    parts.push(subj(how));
    // 六合、三分寫的是順的一面，補上要留意的；四分、對沖補上好的一面；合相補上要留意的
    let tip = t.aspTip[key]?.[kind];
    if (tip) {
      if (kind === 'soft') tip = ['不過', '只是', '但'][s++ % 3] + tip;
      if (tip.includes('要留意的是')) tip = rotate(tip, ['要留意的是', '比較要小心的是', '需要注意的是'], w++);
      if (tip.startsWith('好處是')) tip = rotate(tip, ['好處是', '好的一面是', '往好處看，'], g++);
      parts.push(tip);
    }
    return { a, text: parts.join('') };
  });
}
