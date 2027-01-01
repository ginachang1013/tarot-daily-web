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

/** 六類：跟日記的標籤同一組。每一類收集句子，感情另外有單身、有伴兩句 */
export const CATS = ['感情', '工作', '財務', '人際', '健康', '自我'];
function catBag() {
  const m = Object.fromEntries(CATS.map((c) => [c, { paras: [], tones: [], single: null, partner: null, prio: 99 }]));
  return {
    /** tone：+1 順、−1 要留意、0 不算（八字六類的結論用） */
    add(c, x, tone = 0) { if (x && !m[c].paras.includes(x)) { m[c].paras.push(x); m[c].tones.push(tone); } },
    love(sg, pt, prio = 50) { const L = m['感情']; if (sg && prio < L.prio) Object.assign(L, { single: sg, partner: pt, prio }); },
    has: (c) => m[c].paras.length > 0,
    /** all：六類都列（沒內容的寫 flat）；否則只列有內容的，感情一定列，其他寫進一句 flat */
    out(by, flatOf, { all = true, monthFlat = null } = {}) {
      const keep = all ? CATS : CATS.filter((c) => c === '感情' || m[c].paras.length);
      const cats = keep.map((c) => ({ key: c, by: by[c], paras: m[c].paras.length ? m[c].paras : [flatOf(c)], single: m[c].single, partner: m[c].partner, flat: !m[c].paras.length, _t: m[c].paras.map((x, i) => ({ x, tone: m[c].tones[i] })) }));
      const rest = CATS.filter((c) => !keep.includes(c));
      return { cats, flat: rest.length && monthFlat ? monthFlat.replace('{list}', rest.join('、')) : null };
    },
  };
}
/** 星座行運的六類：每條依據帶時間、順或有壓力、分量，最後每類寫成「結論、建議」，依據照時間分段 */
function astroBag() {
  const m = Object.fromEntries(CATS.map((c) => [c, { items: [], single: null, partner: null, prio: 99 }]));
  return {
    /** it：{ g 排序用, when 時間, tone +1/-1/0, w 分量, text 依據的一行, gist 結論用的短句, why 原因（流月感情用） } */
    add(c, it) { if (!m[c].items.some((x) => x.text === it.text)) m[c].items.push(it); },
    love(sg, pt, prio = 50) { const L = m['感情']; if (sg && prio < L.prio) Object.assign(L, { single: sg, partner: pt, prio }); },
    has: (c) => m[c].items.length > 0,
    m,
  };
}
/** 句子的第一個短句（結論用） */
const gistOf = (x) => x.replace(/^[^：]*：/, '').split(/[，；。]/)[0];
/** 有壓力的相位：結論要寫它要留意的那一半（「機會變多，但容易承諾太多」寫後半）；整句沒有要留意的地方，結論就不把它當壓力 */
const CAUTION = /但|留意|容易|小心|別|壓力|受限|拉扯|考驗|累|疲|誤會|卡|失控|過頭|衝突|調整|放下|波動|起伏|不安|摩擦|吃力|拖延|混亂|打亂|猶豫|不想|勉強|衝動|爭執|心煩|急躁|強勢|太硬|太在意|難兼顧|患得患失/;
function toneGist(sentence, tone) {
  const first = sentence.replace(/^[^：]*：/, '').split('。')[0];
  if (tone >= 0) return { tone, gist: gistOf(first) };
  if (first.includes('但')) return { tone, gist: first.split('但').slice(1).join('但').split(/[，；]/)[0].replace(/^也/, '') };
  const parts = first.split(/[，；]/);
  const hit = parts.find((x) => CAUTION.test(x));
  return hit ? { tone, gist: hit.replace(/^(也要|也|還是)/, '') } : { tone: 0, gist: gistOf(first) };
}
/** 把一類的依據整理成結論、建議和分段的依據 */
function astroCat(c, its, C, { scope, kind, key, whyLove, lab }) {
  const whole = C.whole[kind];
  const by = (a) => [...a].sort((x, y) => y.w - x.w || x.g - y.g);
  const main0 = its.filter((x) => !x.aux), main = main0.length ? main0 : its, pos = by(main.filter((x) => x.tone > 0)), neg = by(main.filter((x) => x.tone < 0)), mid = by(main.filter((x) => !x.tone));
  // 最重的兩段時間：太長的期間（像整年都在的宮位）有別的可寫就先不用；相鄰的併成一段，但不併得太長；
  // 有壓力的時段盡量挑跟順的時段不重疊的，免得讀起來同一段又順又不順
  const CAP = { decade: 4, year: 5, month: 2 }[kind];
  const pick = (arr, avoid = []) => {
    const narrow = arr.filter((x) => x.r[1] - x.r[0] <= CAP), pool = narrow.length ? narrow : arr;
    const free = pool.filter((x) => !avoid.some((r) => x.r[0] <= r[1] && x.r[1] >= r[0]));
    const use = (free.length ? [...free, ...pool.filter((x) => !free.includes(x))] : pool).slice(0, 3);
    const rs = [];
    for (const x of use) {
      const o = rs.find((r) => x.r[0] <= r[1] + 1 && x.r[1] >= r[0] - 1 && Math.max(r[1], x.r[1]) - Math.min(r[0], x.r[0]) <= CAP);
      if (o) { o[0] = Math.min(o[0], x.r[0]); o[1] = Math.max(o[1], x.r[1]); } else if (rs.length < 2 && !rs.some((r) => x.r[0] <= r[1] && x.r[1] >= r[0])) rs.push([...x.r]);
    }
    rs.sort((a, b) => a[0] - b[0]);
    return { rs, top: use[0], when: rs.map((r) => lab(r[0], r[1]).when).join('和') };
  };
  const P = pick(pos), N = pick(neg, P.rs);
  // 順和費力的時段重疊時，把重疊的月份（年份）從順的那邊拿掉；拿完沒了就改拿費力那邊的，結論裡同一段不會又順又費力
  const cutR = (rs, other) => rs.flatMap((r) => { let out = [[...r]]; for (const o of other) out = out.flatMap(([a, b]) => (o[1] < a || o[0] > b ? [[a, b]] : [...(a < o[0] ? [[a, o[0] - 1]] : []), ...(b > o[1] ? [[o[1] + 1, b]] : [])])); return out; });
  const relabel = (X) => { X.when = X.rs.map((r) => lab(r[0], r[1]).when).join('和'); };
  const isWhole = (rs) => rs.some((r) => lab(r[0], r[1]).when === whole);
  if (P.rs.length && N.rs.length && !isWhole(P.rs) && !isWhole(N.rs) && P.rs.some((r) => N.rs.some((o) => r[0] <= o[1] && r[1] >= o[0]))) {
    const pc = cutR(P.rs, N.rs);
    if (pc.length) { P.rs = pc.slice(0, 2); relabel(P); } else { const nc = cutR(N.rs, P.rs); if (nc.length) { N.rs = nc.slice(0, 2); relabel(N); } }
  }
  const pw = P.when, nw = N.when;
  const ty = pos.length && neg.length ? (pw === nw ? 'same' : 'both') : pos.length ? 'pos' : neg.length ? 'neg' : 'mid';
  const mw0 = mid.length ? mid[0].when : '';
  const fill = (tpl, adv) => tpl.replaceAll('{s}', scope).replaceAll('{a}', C.area[c])
    .replaceAll('{pw}', adv && pw === whole ? scope : pw).replaceAll('{nw}', adv && nw === whole ? scope : nw)
    .replaceAll('{pg}', P.top ? P.top.gist : '').replaceAll('{ng}', N.top ? N.top.gist : '');
  const sums = C.sum[(ty === 'pos' && pw === whole) || (ty === 'neg' && nw === whole) ? ty + 'All' : ty];
  let head = fill(pickOf(sums, key + c)).replaceAll('{mw}', mw0 === whole ? '' : mw0).replaceAll('{mg}', mid[0] ? mid[0].gist : '');
  if (whyLove) {
    const ws = [...new Set([P.top, N.top, ...its.filter((x) => x.venus)].filter(Boolean).map((x) => x.why).filter(Boolean))];
    if (ws.length) head += `原因是${ws.join('，')}。`;
  }
  const adv = fill(C.advice[c][ty === 'same' ? 'both' : ty], true).replaceAll('{mw}', mw0 && mw0 !== whole ? mw0 : '這段時間');
  // 依據：同一段時間的放在一起，照時間排
  const groups = [];
  for (const x of [...its].sort((a, b) => a.g - b.g || (a.d || 0) - (b.d || 0))) {
    const gr = groups.find((y) => y.when === x.when);
    if (gr) gr.lines.push(x.text); else groups.push({ when: x.when, g: x.g, lines: [x.text] });
  }
  const sp = (x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2').replace(/(\d)([\p{Script=Han}])/gu, (m, a, b) => (b === '年' || b === '月' || b === '日' ? m : `${a} ${b}`));
  return { head: [sp(head), sp(adv)], basis: groups.map(({ when, lines }) => ({ when, lines })), n: its.length, pr: P.rs, nr: N.rs, sp, tops: [P.top, N.top].filter(Boolean) };
}
/** 六類輸出：有依據的寫結論和建議，沒有的寫一句 flat */
function astroOut(bag, C, by, flatOf, opt) {
  const keep = opt.all ? CATS : CATS.filter((c) => c === '感情' || bag.has(c));
  const cats = keep.map((c) => {
    const M = bag.m[c];
    if (!M.items.length) return { key: c, by: by[c], paras: [flatOf(c)], single: M.single, partner: M.partner, flat: true };
    const r = astroCat(c, M.items, C, { ...opt, whyLove: opt.kind === 'month' && c === '感情' });
    return { key: c, by: by[c], paras: r.head, head: r.head, basis: r.basis, n: r.n, single: M.single, partner: M.partner, flat: false, _x: { its: M.items, pr: r.pr, nr: r.nr, sp: r.sp, tops: r.tops } };
  });
  const rest = CATS.filter((c) => !keep.includes(c));
  return { cats, flat: rest.length && opt.monthFlat ? opt.monthFlat.replace('{list}', rest.join('、')) : null };
}
/** 解讀物件轉成頁面用的欄位：paras 是開頭，cats 是六類，tail 放最後 */
const asRead = (r, tail = []) => ({ paras: r.base, cats: r.cats, flat: r.flat, tail: [...(r.tail || []), ...tail] });
const pickOf = (arr, key) => arr[[...String(key)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % arr.length];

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
  if (!systems[id]) systems[id] = ({ bazi: makeBazi, astro: makeAstro, ziwei: makeZiwei })[id]().then((x) => yearWords(id, x)).catch((e) => { delete systems[id]; throw e; });
  return systems[id];
}
/** 某段時間屬於哪一年：八字以立春換年（丑月在隔年 1 月，仍屬前一年），紫微以農曆年 */
export function periodYear(id, p) {
  if (id === 'ziwei') return p.raw.year;
  if (id === 'bazi') return p.raw.gz[1] === '丑' ? p.start.getFullYear() - 1 : p.start.getFullYear();
  return p.start.getFullYear();
}
const SKIP = new Set(['periods', 'view', 'raw', 'h', 'hs', 'ms', 's', 'start', 'end', 'years']);
/** 把解讀裡的「今年」換成年份：看的不是今年時用 */
export function sayYear(o, label) {
  if (typeof o === 'string') return o.replace(/(?<=[\p{Script=Han}A-Za-z0-9])今年/gu, ` ${label}`).replaceAll('今年', label);
  if (Array.isArray(o)) return o.map((x) => sayYear(x, label));
  if (!o || typeof o !== 'object' || Object.getPrototypeOf(o) !== Object.prototype) return o;
  const out = {};
  for (const [k, v] of Object.entries(o)) out[k] = SKIP.has(k) ? v : sayYear(v, label);
  return out;
}
/** 流年頁、流月頁看的不是今年時，「今年」改寫成那一年的年份 */
/** 感情的單身、有伴兩句：照感情第一段最先講到的事挑主題，再照第幾期輪流用四組，相鄰兩期不同、十期裡同一句最多三次 */
function loveTails(o, n, LT) {
  const c = o?.cats?.find((x) => x.key === '感情'); if (!c || (!c.single && !c.partner) || !LT) return o;
  const t = String((c.paras || []).find((x) => typeof x === 'string') || ''), head = t.split('。').slice(0, 3).join('。');
  let best = null; for (const tp of LT.topics) { const m = head.match(new RegExp(tp.re)); if (m && (!best || m.index < best.i)) best = { i: m.index, tp }; }
  const v = best ? best.tp.v : LT.gen, [sg, pt] = v[((n % v.length) + v.length) % v.length];
  c.single = sg; c.partner = pt; return o;
}
async function yearWords(id, x) {
  const LT = await texts('love-tails').catch(() => null);
  const cur = () => periodYear(id, x.periodAt(new Date()));
  const year0 = x.year.bind(x), detail0 = x.detail.bind(x), dec0 = x.decade?.bind(x);
  x.year = (y) => { const o = loveTails(year0(y), y, LT); return y === cur() ? o : sayYear(o, `${y} 年`); };
  x.detail = (p) => { const y = periodYear(id, p), o = loveTails(detail0(p), p.start ? p.start.getFullYear() * 12 + p.start.getMonth() : y, LT); return y === cur() ? o : sayYear(o, `${y} 年`); };
  if (dec0) x.decade = (k) => loveTails(dec0(k), typeof k === 'number' ? k : new Date().getFullYear(), LT);
  return x;
}
export function resetSystems() { delete systems.bazi; delete systems.astro; delete systems.ziwei; birthCache = undefined; }
async function birth() {
  if (birthCache === undefined) birthCache = (await getBirth()) || null;
  return birthCache;
}

// ---------- 八字 ----------
// ---- 八字、紫微共用的白話段落：一條主線（課題）、其他時間點照時間寫進故事、最後是訊號和做法 ----
const PG = {
  openMid: ['{Y}{a}沒有大起大落{w}比較常碰到的是這樣的情況：', '{a}方面，{Y}整體平穩{w}日常裡比較會出現的是：', '{Y}{a}起伏不大{w}比較明顯的是這一點：'],
  open: ['{Y}{a}的課題是{tm}。', '{Y}在{a}上，最重要的功課是{tm}。', '說到{a}，{Y}要做的是{tm}。', '{a}方面，{Y}的重點是{tm}。'],
  at: ['這在{w}最明顯：', '{w}最容易感覺到：', '最明顯的是{w}，'],
  whole: { up: ['另一方面，{t}。', '也有好的部分：{t}。'], down: ['同時也要留意，{t}。', '要小心的是，{t}。'], sameP: ['此外，{t}。', '還有一個好處：{t}。'], sameN: ['同時，{t}。', '再加上{t}。'], mid: ['另外，{t}。', '還有一件事：{t}。'] },
  ev: {
    first: { up: ['{w}會比較好過：{t}。', '{w}是比較順的時候：{t}。'], down: ['{w}要多留意：{t}。', '{w}比較吃力：{t}。'], sameN: ['{w}也要多留意：{t}。', '另外，{w}{t}。'], sameP: ['{w}也比較順：{t}。', '另外，{w}{t}。'], mid: ['{w}{t}。', '另外，{w}{t}。'] },
    next: { up: ['到了{w}，情況會好一點：{t}。', '{w}則比較順：{t}。', '{w}會更好過一些：{t}。'], down: ['到了{w}，要多留意：{t}。', '{w}則要放慢：{t}。'], sameN: ['{w}也要小心：{t}。', '到了{w}，{t}。'], sameP: ['{w}同樣是好時機：{t}。', '到了{w}，{t}。'], mid: ['到了{w}，{t}。', '{w}則是{t}。'] },
  },
  sign: { neg: ['最早的訊號通常是{s}。', '可以留意一個徵兆：{s}。', '如果發現{s}，就是該調整的時候。'], pos: [''], mid: ['當{s}，可以這樣安排：', '如果發現{s}，可以這樣調整：', '可以留意一個徵兆：{s}。'] },
};
const spG = (x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2').replace(/(\d)([\p{Script=Han}])/gu, (m, p1, p2) => (p2 === '年' || p2 === '月' || p2 === '日' ? m : `${p1} ${p2}`)).replace(/  +/g, ' ');
/** 依據裡跟看得到的段落重複的句子拿掉（同一頁不重複） */
const dedupBasis = (lines, shown) => lines.map((l) => l.split(/(?<=[。；])/).filter((q) => { const k = q.trim().replace(/[。；]$/, ''); return k.length < 8 || !shown.includes(k); }).join('').trim()).filter((l) => l && !/^[^：]{1,8}：$/.test(l));
/** facts：[{card, w, win, sg}]；evs：[{label, t, sg, ord, r}]（轉折的時間點） */
function proseGen(a, Y, facts, evs, page, opt = {}) {
  const k = page.i++, v = (page.seed + k) % 2, pick = (arr, n = k) => arr[(page.seed + n) % arr.length];
  const pickU = (arr, n = k) => { for (let i = 0; i < arr.length; i++) { const x = arr[(page.seed + n + i) % arr.length]; if (!page.tpl.has(x)) { page.tpl.add(x); return x; } } return pick(arr, n); };
  const fs = [...facts].sort((p, q) => q.w - p.w);
  const top = fs[0], negTop = fs.find((f) => f.sg < 0);
  const theme = negTop && top && negTop.w >= 0.55 * top.w ? negTop : top;
  const out = [];
  const tTone = theme ? theme.sg : 0;
  const rel = (e) => (!e.sg ? 'mid' : tTone && e.sg !== tTone ? (e.sg > 0 ? 'up' : 'down') : !tTone ? (e.sg > 0 ? 'up' : 'down') : e.sg > 0 ? 'sameP' : 'sameN');
  const sup = fs.find((f) => f !== theme && f.card.th !== theme?.card.th);
  const thLk = (cd) => { if (cd.god && cd.lk.length) return cd.lk[0].replace(/。$/, ''); const tb = new Set([...cd.th].slice(0, -1).map((ch, i) => ch + cd.th[i + 1])), ov = [...tb].filter((q) => cd.lk[0].includes(q)).length / Math.max(1, tb.size); return ov > 0.3 ? cd.lk[0].replace(/。$/, '') : `${cd.th}，${cd.lk[0].replace(/。$/, '')}`; };
  // 第一段：課題、平常的樣子、另一個長時間的影響、這一年的背景
  if (theme) {
    const c = theme.card, w = theme.win;
    let p1 = (c.mid && !c.open ? pickU(PG.openMid).replace('{Y}', Y).replace('{a}', a).replace('{w}', w ? `，${w}` : '，') : (c.open || pickU(PG.open)).replace('{Y}', Y).replace('{a}', a).replace('{tm}', c.tm) + (w ? pickU(PG.at, k + 1).replace('{w}', w) : '')) + (c.lkOrd || (c.lk.length > 1 && c.lk[1].startsWith('另')) ? c.lk.join('') : c.lk[v % c.lk.length] + (c.lk.length > 1 ? c.lk[1 - v] : ''));
    const sup2 = opt.two && sup && fs.find((f) => f !== theme && f !== sup && f.sg === tTone && f.card.th !== theme.card.th && f.card.th !== sup.card.th && !f.win);
    if (sup2) { p1 = pickU(PG.open).replace('{Y}', Y).replace('{a}', a).replace('{tm}', c.tm) + (w ? pickU(PG.at, k + 1).replace('{w}', w) : '') + c.lk[0]; page.tpl.add('x'); p1 += pickU(PG.whole[rel(sup2)], k + 4).replace('{t}', thLk(sup2.card)); }
    if (sup) {
      const st = thLk(sup.card);
      p1 += sup.win && sup.win !== w ? (sup.sg && sup.sg !== tTone ? (sup.sg > 0 ? `到了${sup.win}，情況會好一點：${st}。` : `到了${sup.win}，要多留意：${st}。`) : `到了${sup.win}，${st}。`)
        : sup.win && sup.win === w && sup.sg && sup.sg !== tTone ? (sup.sg > 0 ? `同一段時間裡也有比較順的事：${st}。` : `同一段時間裡也有要小心的事：${st}。`)
          : pickU(PG.whole[rel(sup)], k + 2).replace('{t}', st);
    }
    if (sup && sup.card.god && sup.card.lk.length > 1 && !p1.includes(sup.card.lk[1])) p1 += sup.card.lk[1];
    if (opt.ctx) p1 += opt.ctx;
    out.push(p1);
  } else if (opt.ctx) out.push(opt.ctx);
  // 第二段：早期訊號和怎麼做
  if (theme) {
    const here = (t, w) => t.replace(/這段時間/g, w || Y);
    let p2 = (theme.card.sg ? pickU(PG.sign[tTone > 0 ? 'pos' : tTone < 0 ? 'neg' : 'mid'], k + 5) : '').replace('{s}', theme.card.sg).replace('發現你發現', '發現').replace('當你發現', '當') + here(theme.card.dd[0], theme.win);
    if (theme.card.god && theme.card.dd.length > 1) p2 += here(theme.card.dd[1], theme.win);
    if (sup && sup.card.god && sup.card.sg && sup.win && sup.win !== theme.win && !p2.includes(sup.card.sg)) p2 += `${sup.win}的訊號則是${sup.card.sg}。`;
    if (sup && sup.sg && sup.sg === -tTone) p2 += here(sup.card.dd[(page.seed + 1) % sup.card.dd.length], sup.win);
    else if (!theme.card.god && theme.card.dd.length > 1) p2 += here(theme.card.dd[1], theme.win);
    out.push(p2);
  }
  // 第三段：轉折的時間點
  const E = [];
  for (const e of evs) {
    if (E.length >= (opt.cap || 3)) break;
    if (E.some((x) => x.t === e.t || (x.w === e.label && x.sg === e.sg))) continue;
    E.push({ w: e.label, t: e.t, sg: e.sg, r: e.r || [e.ord, e.ord], ord: e.ord, peak: e.peak });
  }
  if (E.length) {
    const timed = E.sort((p, q) => p.ord - q.ord);
    out.push(timed.map((e, j) => (e.peak ? `{w}是${{ 錢: '錢的事', 自己: '自己的狀態' }[a] || a}${e.sg < 0 ? '最要小心' : '最順'}的時候：{t}。`
      : (timed.slice(0, j).some((q) => q.sg && e.sg && q.sg !== e.sg && q.r[0] === e.r[0] && q.r[1] === e.r[1]) || (theme && theme.win && e.w === theme.win && e.sg && e.sg !== tTone)) ? (e.sg < 0 ? '同一段時間裡，{w}同時有要小心的事：{t}。' : '同一段時間裡，{w}也有比較順的事：{t}。')
        : pickU(PG.ev[j ? 'next' : 'first'][j && timed[j - 1].sg === e.sg && e.sg ? (e.sg > 0 ? 'sameP' : 'sameN') : j && e.sg && timed[j - 1].sg && timed[j - 1].sg !== e.sg ? (e.sg > 0 ? 'up' : 'down') : rel(e)], k + 3 + j)).replace('{w}', e.w).replace('{t}', e.peak ? e.t.replace(/^前面說的情況會更明顯，/, theme?.card.th ? `${theme.card.th.replace(/。$/, '')}，` : '') : e.t)).join(''));
  }
  return out.map((x) => spG(x.replace(/([月年])前面說的情況/g, '$1，前面說的情況').replace(/(下半年最明顯|最明顯的是下半年|下半年最容易感覺到)(.*?)到了上半年，(?:([^：。，]{2,8})：)?/, (m0, a, b, l) => `${a}${b}上半年則${l || '是'}：`)));
}
/** 比較順、比較吃力的年份或月份：時間後面直接接那時候的事，例如「2019 年在心情上體力比較好」 */
function whenLine(best, worst) {
  const one = (x, sg) => { const m = x.match(/^(.+?(?:年|月|起）|那個月))，(.+)$/), tag = sg > 0 ? '比較順' : '比較吃力'; return m ? (/最順|最吃力/.test(m[2]) ? `${m[1]}${m[2]}` : `${m[1]}${tag}：${m[2]}`) : `${x}${tag}`; };
  return [best ? one(best, 1) : '', worst ? one(worst, -1) : ''].filter(Boolean).join('；') + '。';
}
/** 重點框：課題、樣子、訊號、做法，另一面，最好用和最要小心的時候 */
function boxGen(facts, lv, W, seen, areaOf, best, worst, opt = {}) {
  const fresh = (arr) => arr.find((x) => !seen.includes(x.replace(/。$/, ''))) || '';
  const fs = [...facts].sort((p, q) => q.w - p.w), neg = fs.find((f) => f.sg < 0), pos = fs.find((f) => f.sg > 0);
  const theme = lv && lv.dots <= 2 ? neg || pos : lv && lv.dots >= 4 ? pos || neg : neg && fs[0] && neg.w >= 0.55 * fs[0].w ? neg : fs[0];
  const head = `${W}${lv?.name ? `整體${lv.name}，` : ''}`;
  if (!theme) return { s1: spG(`${head}沒有特別強的助力或壓力，照自己的步調安排就好。`), more: [best || worst ? spG(whenLine(best, worst)) : ''].filter(Boolean) };
  const c = theme.card, lk = fresh(c.lk), dd = fresh(c.dd), sg = opt.sign || !seen.includes(c.sg) ? c.sg : '';
  if (best) best = best.replace(`，${c.th}`, theme.sg > 0 && c.tn ? `，${c.tn}` : ''); if (worst) worst = worst.replace(`，${c.th}`, theme.sg < 0 && c.tn ? `，${c.tn}` : '');
  const s1 = `${head}${theme.sg > 0 ? '助力主要在' : '壓力主要在'}${theme.area || areaOf(theme.c)}${theme.win ? `，${theme.win}最明顯` : ''}：${c.th}。${lk}` + (sg ? `早期的訊號是${sg}${dd ? `；這時候${dd}` : '。'}` : dd ? dd : '');
  const catTh = (cc) => { const cs = fs.filter((f) => f.c === cc), t0 = cs[0], n0 = cs.find((f) => f.sg < 0); return n0 && t0 && n0.w >= 0.55 * t0.w ? n0 : t0; };
  const other = [...new Set(fs.map((f) => f.c))].filter((cc) => cc !== theme.c).map(catTh).filter((f) => f && f.sg === -(theme.sg || 1)).slice(0, 2);
  const same = [...new Set(fs.map((f) => f.c))].filter((cc) => cc !== theme.c).map(catTh).find((f) => f && theme.sg && f.sg === theme.sg && f.card.th !== c.th);
  const s1b = same ? (theme.sg < 0 ? `${same.area || areaOf(same.c)}也要多花一點力氣：${same.card.th}。` : `${same.area || areaOf(same.c)}也比較順：${same.card.th}。`) : '';
  for (const f of other) { if (best) best = best.replace(`，${f.card.th}`, `，${areaOf(f.c)}最順`); if (worst) worst = worst.replace(`，${f.card.th}`, `，${areaOf(f.c)}最吃力`); }
  const p2 = other.length ? (theme.sg < 0 ? `另一方面，${other[0].area || areaOf(other[0].c)}比較順：${other[0].card.th}。` : `要留意的是${other[0].area || areaOf(other[0].c)}：${other[0].card.th}。`) + (other[1] ? `${other[1].area || areaOf(other[1].c)}也${theme.sg < 0 ? '是，' : '要多花一點心思，'}${other[1].card.th}。` : '') : '';
  const p3 = best || worst ? whenLine(best, worst) : '';
  return { s1: spG(s1 + s1b), more: [p2, p3].filter(Boolean).map(spG) };
}

async function makeBazi() {
  const [lib, t, b, BZ, SCA] = await Promise.all([B.loadLunar(), texts('bazi-texts'), birth(), texts('bazi-scenes'), texts('astro-scenes')]);
  const SCQ = SCA.quiet || {};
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
  /** 這一年走的大運：前五年或後五年那一段（起運前、沒填性別時沒有） */
  const dayunPart = (y) => {
    const d = B.dayunAt(chart, y);
    if (!d) return null;
    const front = y - d.startYear < 5, hv = B.dayunHalves(chart, d.gz);
    return { d, front, half: front ? '前五年' : '後五年', score: front ? hv.front : hv.back, level: front ? hv.frontLevel : hv.backLevel };
  };
  /** 換大運（或起運）的日子落在哪個八字年：立春前換的還算前一年。大運的年份照西曆標，所以那一年的等級用換之前的大運 */
  const switches = new Map();
  if (chart?.dayun) chart.dayun.list.forEach((d, i, list) => {
    const date = new Date(d.startYear, chart.dayun.startMonth - 1, chart.dayun.startDay, 12);
    const late = date < months(d.startYear)[0].start;
    switches.set(late ? d.startYear - 1 : d.startYear, { d, old: list[i - 1] || null, date, late });
  });
  const switchLine = (w, when) => {
    const T = t.dayunSwitch, fill = (x) => x.replace('{d}', `${when}${md(w.date)}`).replaceAll('{gz}', w.d.gz).replaceAll('{old}', w.old?.gz || '').replace('{olv}', w.old ? B.dayunHalves(chart, w.old.gz).backLevel.name : '').replace('{lv}', B.dayunHalves(chart, w.d.gz).frontLevel.name);
    return fill(T[w.old ? 'next' : 'first']) + fill(T[w.late ? 'late' : 'same']);
  };
  // 流年 = 流年干支（減掉個人平均）＋ 大運這五年分數的一半。own = 流年干支自己的等級
  const yearScore = (y) => {
    if (!yearCacheS.has(y)) {
      const s = B.scorePillar(chart, B.GANS[(y + 56) % 10] + B.ZHIS[(y + 56) % 12]), dy = dayunPart(y);
      const baseItem = { kind: 'base', label: '個人平均校正', pts: r1(-base) };
      yearCacheS.set(y, { ...finish(s, [baseItem, ...(dy ? [{ kind: 'dayun', label: `大運底色（${dy.d.gz}大運${dy.half}分數的一半）`, pts: r1(dy.score / 2) }] : [])]), own: finish(s, [baseItem]).level, dy });
    }
    return yearCacheS.get(y);
  };
  /** 節氣月屬於哪個八字年：丑月從國曆 1 月開始，算前一年 */
  const yearOf = (m) => (m.start.getMonth() === 0 ? m.start.getFullYear() - 1 : m.start.getFullYear());
  const monthScore = (m) => finish(B.scorePillar(chart, m.gz), [
    { kind: 'base', label: '個人平均校正', pts: r1(-base) },
    { kind: 'year', label: `流年底色（${m.yearGz}年分數的一半）`, pts: r1(yearScore(yearOf(m)).score / 2) },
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
  const G2CAT = { 官殺: '工作', 財: '財務', 比劫: '人際', 印: '自我', 食傷: '自我' };
  const POS2CAT = { year: '人際', month: '工作', day: '感情', time: '工作' };
  const STAR2CAT = { 天乙貴人: '人際', 文昌: '自我', 桃花: '感情', 驛馬: '自我', 華蓋: '自我' };
  const C = t.cat;
  const TJ = (j) => (j === 'fav' ? 1 : j === 'unfav' ? -1 : 0);
  const WHEN = { 流年: '今年', 流月: '這個月', 大運: '這十年' };
  const HALF = { 流年: ['上半年', '下半年'], 流月: ['上半個月', '下半個月'], 大運: ['前五年', '後五年'] };
  const gender = () => chart.birth?.gender;
  /** 感情：日支（夫妻宮）、配偶星、剋配偶星的字、桃花、天干合日主 */
  /** 沖、合到的地支對你是喜用還是忌神，會改變這件事的好壞 */
  let relSaid = new Set(); // 同一頁裡同一個地支只說明一次
  const relEffect = (kind, p) => {
    if (relSaid.has(kind + p.zhi)) return '';
    relSaid.add(kind + p.zhi);
    const j = B.zhiJudge(chart, p.zhi);
    return t.relEffect[kind]?.[j]?.replace('{z}', p.zhi) || '';
  };
  /** 沖、合在總結裡算順還是要留意：跟計分同一個方向 */
  const sideOf = (lv) => (lv.dots >= 4 ? 'fav' : lv.dots <= 2 ? 'unfav' : 'mid');
  const relSide = (kind, p) => { const j = B.zhiJudge(chart, p.zhi); return kind === 'chong' ? (j === 'unfav' ? 'pos' : 'neg') : j === 'fav' ? null : 'pos'; };
  function loveInto(bag, kind, gz, gods, rels) {
    const when = WHEN[kind];
    const gd = gender();
    const day = chart.pillars[2];
    for (const r of rels.filter((x) => x.pos === 'day')) {
      const k = r.kind === 'ganhe' ? 'ganhe' : r.kind;
      const T = C.day[k]; if (!T) continue;
      const head = k === 'ganhe' ? `${gz[0]}合你的日主${chart.dm}。` : k === 'fuyin' ? '' : `${gz[1]}${{ chong: '沖', he: '六合', xing: r.name === '自刑' ? '自刑' : '刑', hai: '害' }[k]}你的日支${day.zhi}。`;
      bag.add('感情', head + (k === 'fuyin' ? '' : def(relKey(r))) + T.t + relEffect(k, day), k === 'he' ? (relSide('he', day) === 'pos' ? 1 : 0) : k === 'ganhe' ? 0 : -1);
      bag.love(T.s, T.p, { chong: 1, fuyin: 2, xing: 4, hai: 5, he: 6, ganhe: 7 }[k]);
    }
    if (gd === '男' || gd === '女') {
      const sg = gd === '女' ? '官殺' : '財', cg = gd === '女' ? '食傷' : '比劫';
      const sp = gods.filter((x) => B.GROUP[x.god] === sg), cl = gods.filter((x) => B.GROUP[x.god] === cg);
      if (sp.length) {
        const x = sp[0], j = B.judgeOf(chart, x.god);
        bag.add('感情', `${C.spouse[gd]}，${sp.map((y) => `${y.at}的${y.god}`).join('、')}就是配偶星。${C.spouseGod[x.god]}，${C.spouseJudge[j].t}`, TJ(j));
        bag.love(C.spouseJudge[j].s, C.spouseJudge[j].p, 3);
      }
      if (cl.length) {
        const src = cl.map((y) => `${y.at}的${y.god}`).join('、');
        bag.add('感情', (sp.length ? C.clash[gd].both : noSpouse(gd, sg, when, gz, rels) + C.clash[gd].t).replace('{src}', src), -1);
        bag.love(C.clash[gd].s, C.clash[gd].p, 4);
      }
    }
    if (B.shenshaOf(chart, gz[1]).includes('桃花')) { bag.add('感情', `${when}地支${gz[1]}${C.peach.t}`); bag.love(C.peach.s, C.peach.p, 3); }
    if (!(gd === '男' || gd === '女') && bag.has('感情') && kind !== '流月') bag.add('感情', C.noGender);
  }
  /** 天干和地支本氣沒有配偶星時：可能藏在地支裡，或由三合、半合合出來 */
  function noSpouse(gd, sg, when, gz, rels) {
    const hid = B.HIDE[gz[1]].slice(1).map((g) => B.tenGod(chart.dm, g)).find((g) => B.GROUP[g] === sg);
    const he = rels.find((r) => (r.kind === 'sanhe' || r.kind === 'banhe') && r.group === sg);
    if (hid) return `${C.spouse[gd]}，${when}配偶星${hid}只藏在地支${gz[1]}裡、不明顯；`;
    if (he) return `${C.spouse[gd]}，${when}配偶星沒有直接出現，只由${he.kind === 'sanhe' ? '三合' : '半合'}的${he.el}帶出來；`;
    return `${C.spouse[gd]}，${when}沒有配偶星；`;
  }
  const loveFlat = (kind, key) => ({ t: `${WHEN[kind]}${(gender() === '男' || gender() === '女') ? C.loveFlat.t : C.loveFlat.tNoGender}`.replace('感情照平常的步調', kind === '流月' ? '感情照今年的走向' : '感情照平常的步調'), s: pickOf(C.loveFlat.s, key), p: pickOf(C.loveFlat.p, key) });
  /** 地支整體的喜忌：本氣和藏干合起來跟本氣同方向才算，互相抵消就當不算喜忌 */
  const zhiJ = (x) => { const j = B.judgeOf(chart, x.god), z = B.zhiJudge(chart, x.ch); return j === z ? j : 'mid'; };
  /** 健康：只看作息、壓力和體力 */
  function healthInto(bag, kind, gods, rels) {
    const when = WHEN[kind];
    const js = [B.judgeOf(chart, gods[0].god), zhiJ(gods[1])];
    const key = gods.map((x) => x.ch).join('');
    if (js[0] === 'unfav' && js[1] === 'unfav') bag.add('健康', `${when}${pickOf(C.health.bothUnfav, key)}`, -1);
    else if (js[0] === 'fav' && js[1] === 'fav') bag.add('健康', `${when}${pickOf(C.health.bothFav, key)}`, 1);
    else if (js[0] === 'unfav') bag.add('健康', C.health.stemUnfav.replace('{god}', gods[0].god).replace('{first}', HALF[kind][0]), -1);
    else if (js[1] === 'unfav') bag.add('健康', C.health.branchUnfav.replace('{god}', gods[1].god).replace('{second}', HALF[kind][1]), -1);
    if (chart.strength === 'weak' && !chart.special) {
      const g = gods.find((x) => B.GROUP[x.god] === '官殺' && B.judgeOf(chart, x.god) === 'unfav');
      if (g) bag.add('健康', C.health.pressure.replace('{god}', g.god), -1);
    }
    const r = rels.find((x) => x.pos === 'day' && ['chong', 'xing', 'hai'].includes(x.kind));
    if (r) bag.add('健康', C.health.day.replace('{rel}', { chong: '被沖', xing: '相刑', hai: '相害' }[r.kind]).replace('這段時間', { 流年: '這一年', 流月: '這個月', 大運: '這十年' }[kind]), -1);
  }
  /** 沖合刑害的意思：先放記號，整頁排好後只在第一次出現的地方補一句 */
  const def = (k) => `\u0001${k}\u0001`;
  const settle = (cats) => {
    const said = new Set();
    for (const c of cats) c.paras = c.paras.map((x) => x.replace(/\u0001(.+?)\u0001/g, (_, k) => (said.has(k) ? '' : (said.add(k), t.relDef[k]))));
    return cats;
  };
  const relKey = (r) => ({ chong: '沖', he: '六合', hai: '相害', ganhe: '天干合', sanhe: '三合', banhe: '三合', xing: r.name === '自刑' ? '自刑' : '相刑' })[r.kind];
  const dayHe = (z, r, j) => t.deep.dayHe.replace('{z}', z).replace('{zs}', r.ps.map((p) => p.zhi).join('、')).replace('{k}', r.kind === 'sanhe' ? '三合' : '半合').replaceAll('{el}', r.el).replace('{d}', chart.pillars[2].zhi).replace('{g}', r.group).replace('{j}', t.deep.dayHeJ[j]);
  const flatOf = (kind) => (c) => (c === '感情' ? loveFlat(kind, '').t : c === '健康' ? `${WHEN[kind]}${C.health.flat}` : `${WHEN[kind]}${C.flat[c]}`);
  /** 藏干讓地支整體的好壞跟本氣不同時，說明一句 */
  const hideLine = (zhi, jz) => t.hideLine[jz].replaceAll('{z}', zhi).replace('{list}', B.HIDE[zhi].slice(1).map((g) => `${g}（${B.tenGod(chart.dm, g)}）`).join('和'));

  // ---- 八字六類加長：結論放最前面、本命背景一句、原本的內容、每個月的節奏（流年）、具體做法 ----
  const DD = t.deep;
  const strip = (x) => x.replace(/\u0001.+?\u0001/g, '');
  /** 結論用的半句：有好壞時取「對你…，」後面那句；「受X影響，」去掉；有冒號取冒號後；否則取第一句最後一段 */
  const gistB = (x, tone = 0) => { const he = strip(x).match(/(三合|半合)(.)/); return gistB0(x, tone).replace(/^(今年|這個月|這十年)/, '').replace(/^被.{1,2}代表/, '').replace(/^這股力量/, he ? `${he[1]}${he[2]}的力量` : '這股力量'); };
  const gistB0 = (x, tone = 0) => {
    const y = strip(x).replace(/^[^。]{1,6}(沖|六合|刑|自刑|害|合)你的日[支主][^。]*。/, '');
    const m = tone && y.match(/對你[^，。：]{0,10}[，：]([^，。；]+)/);
    if (m) return m[1];
    if (/^受.{1,4}影響，/.test(y)) return y.replace(/^受.{1,4}影響，/, '').split(/[，。；]/)[0];
    const i = y.indexOf('：');
    if (i >= 0) return y.slice(i + 1).split(/[，。；]/)[0];
    return y.split('。')[0].split('；').pop().split('，').pop();
  };
  const jw = (g) => DD.jWord[B.judgeOf(chart, ({ 比劫: '比肩', 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[g])];
  const bgB = (c) => {
    const gd = gender(), A = chart.gejuA || { ok: [] };
    const fillB = (x, o) => Object.entries({ ...o, ...Object.fromEntries(Object.entries(DD.grpPlain).map(([k, v]) => ['p' + k, v])) }).reduce((a, [k, v]) => a.replaceAll(`{${k}}`, v), x);
    if (c === '工作') return fillB(DD.bg[c], { geju: chart.geju, j: jw('官殺') });
    if (c === '財務') { const sh = A.ok.filter((k) => /生財/.test(k)); return fillB(DD.bg[c], { j: jw('財'), sheng: sh.length ? DD.sheng.replace('{x}', sh.join('、')) : '' }); }
    if (c === '感情') return fillB(DD.bg[c], { z: chart.pillars[2]?.zhi || '', spouse: gd === '男' || gd === '女' ? DD.spouseG.replace('{g}', gd === '女' ? '官殺' : '財').replace('{j}', jw(gd === '女' ? '官殺' : '財')) : '' });
    if (c === '人際') return fillB(DD.bg[c], { j: jw('比劫') });
    if (c === '健康') return fillB(DD.bg[c], { st: DD.stWord[chart.special ? 'special' : chart.strength] });
    return fillB(DD.bg[c], { j1: jw('印'), j2: jw('食傷') });
  };
  /** 流年每個月：天干、地支本氣的十神歸到哪一類、對你好不好；感情另看沖合日支，健康看天干地支是否都是忌神 */
  /** 格局句的好壞：碰到相神算順，碰到怕見的十神又沒化解算費力 */
  const gjTone = (x) => (/相神/.test(x) && !/怕見/.test(x) ? 1 : /怕見/.test(x) && !/化解|影響比較輕/.test(x) ? -1 : 0);
  const monthTally = (y) => gzTally(months(y));
  const gzTally = (list) => list.map((m) => {
    const v = Object.fromEntries(CATS.map((c) => [c, { v: 0, why: [] }]));
    const sg = B.tenGod(chart.dm, m.gz[0]), bgd = B.tenGod(chart.dm, B.HIDE[m.gz[1]][0]);
    const j0 = B.judgeOf(chart, sg), j1 = B.zhiJudge(chart, m.gz[1]);
    const put = (c, n, w) => { if (!n) return; v[c].v += n; v[c].why.push([n, w]); };
    put(G2CAT[B.GROUP[sg]], TJ(j0), `天干${sg}`);
    put(G2CAT[B.GROUP[bgd]], TJ(j1), `地支${bgd}`);
    const day = chart.pillars[2];
    if (day) { const r = B.zhiRel(m.gz[1], day.zhi); if (r === 'chong') put('感情', -1, `${m.gz[1]}沖日支`); if (r === 'he') put('感情', 1, `${m.gz[1]}合日支`); }
    if (j0 === 'unfav' && j1 === 'unfav') put('健康', -1, '天干地支都是忌神'); if (j0 === 'fav' && j1 === 'fav') put('健康', 1, '天干地支都是喜用');
    return { m, v };
  });
  const B_EL = ['木', '火', '土', '金', '水'];
  /** 調候：生在冬天或夏天、命盤偏冷或偏熱的人，這段時間的干支有沒有帶到需要的五行 */
  const tiaoLine = (gz, w) => {
    const T = chart.tiaohou; if (!gz || !T) return '';
    const els = [B.element(gz[0]), B.zhiElement(gz[1])], opp = T.season === 'cold' ? '水' : '火';
    const has = els.includes(T.el), op = !has && els.every((e) => e === opp);
    if (!has && !op) return '';
    const X = DD.tiao, base = X.line.replace('{season}', X.season[T.season]).replace('{feel}', X.feel[T.season]).replace('{el}', T.el);
    return base + (has ? X.has.replace('{good}', X.good[T.season]) : X.opp.replace('{oel}', opp).replace('{bad}', X.bad[T.season])).replace('{w}', w).replace('{gz}', gz).replace('{el}', T.el);
  };
  /** 每一類比較順、比較費力的月份（或年份）：最多各三個；流年重點框也用這份，兩邊才不會講不一樣 */
  const rhythmSets = (tally) => Object.fromEntries(CATS.map((c) => {
    const ord = (a, z) => (a.m.start ? a.m.start - z.m.start : a.m.y - z.m.y);
    const allP = tally.filter((x) => x.v[c].v >= 1), allN = tally.filter((x) => x.v[c].v <= -1);
    const P = [...allP].sort((a, z) => z.v[c].v - a.v[c].v).slice(0, 3).sort(ord), N = [...allN].sort((a, z) => a.v[c].v - z.v[c].v).slice(0, 3).sort(ord);
    return [c, { P, N, more: allP.length > P.length || allN.length > N.length }];
  }));
  const BG_GRP = { 工作: ['官殺'], 財務: ['財'], 人際: ['比劫'], 自我: ['印', '食傷'] };
  const rhythmB = (c, tally, yr = false, sets = rhythmSets(tally)) => {
    const why = (x, sg) => x.v[c].why.filter(([n]) => Math.sign(n) === sg).map(([, w]) => w);
    const lab = (x, sg) => (yr ? DD.yLab.replace('{y}', x.m.y) : DD.mLab.replace('{d}', md(x.m.start))).replace('{gz}', x.m.gz).replace('{why}', why(x, sg).join('、'));
    const { P, N, more } = sets[c], u = yr ? 'y' : 'm';
    if (!P.length && !N.length) return (yr ? DD.rhythmYFlat : DD.rhythmFlat).replace('{a}', DD.area[c]);
    const head = yr ? '照每一年的干支，' : '照每個月的干支，';
    const body = `${head}${DD.area[c]}${P.length ? `在${yr ? ' ' : ''}${P.map((x) => lab(x, 1)).join('、')}比較順` : ''}${P.length && N.length ? '，' : ''}${N.length ? `在${yr ? ' ' : ''}${N.map((x) => lab(x, -1)).join('、')}比較費力` : ''}。`;
    // 名詞說明：月份後面括號裡的十神屬於哪一組、為什麼順或費力
    const gods = new Map(), rels = new Set();
    for (const [arr, sg] of [[P, 1], [N, -1]]) for (const x of arr) for (const w of why(x, sg)) {
      const m = w.match(/^(?:天干|地支)(.{2})$/);
      if (m && B.GROUP[m[1]]) { const gp = B.GROUP[m[1]]; if (!gods.has(gp)) gods.set(gp, new Set()); gods.get(gp).add(m[1]); }
      const r = w.match(/(沖|合)日支$/); if (r) rels.add(r[1]);
    }
    const jOf = (gp) => B.judgeOf(chart, gp === '比劫' ? '比肩' : ({ 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[gp]);
    const expl = [...gods].slice(0, 2).map(([gp, set]) => DD.grpWhy.replaceAll('{grp}', gp).replace('{gods}', [...set].join('、')).replace('{plain}', (BG_GRP[c] || []).includes(gp) ? '' : `，${DD.grpPlain[gp]}`).replace('{j}', DD.jWord[jOf(gp)].replace(/（.*）/, '')).replace('{when}', yr ? '那幾年' : '那幾個月').replace('{a}', G2CAT[gp] === c ? '' : `對${DD.area[c]}來說`).replace('{tw}', DD.grpTw[jOf(gp)] || '起伏不大'));
    const rx = [...rels].map((r) => DD.relWhy[r] + '。');
    return body + (more ? DD.rhythmMoreN[u] : DD.rhythmTail[u]) + [...expl, ...rx].join('');
  };
  /** 具體做法：哪幾個月（哪幾年）推進、哪幾段放慢，這段時間的十神落在這一類該怎麼用 */
  const todoB = (c, { kind, sets, gz, ty }) => {
    const out = [];
    let hadG = false;
    if (sets) {
      const { P, N } = sets[c], lb = (x) => (x.m.start ? DD.todoMLab.replace('{gz}', x.m.gz).replace('{d}', md(x.m.start)) : `${x.m.y} 年`), T = DD.todoT[c];
      const ps = [P.length ? T.p.replace('{p}', P.map(lb).join('、')) : '', N.length ? T.n.replace('{n}', N.map(lb).join('、')) : ''].filter(Boolean);
      if (ps.length) out.push(ps.join('；') + '。');
    }
    if (gz) {
      const sg = B.tenGod(chart.dm, gz[0]), bgd = B.tenGod(chart.dm, B.HIDE[gz[1]][0]);
      const grp = new Map();
      for (const [at, god, j] of [['天干', sg, B.judgeOf(chart, sg)], ['地支', bgd, B.zhiJudge(chart, gz[1])]]) {
        const gp = B.GROUP[god];
        if (G2CAT[gp] !== c || j === 'mid') continue;
        const k = gp + j; if (!grp.has(k)) grp.set(k, { gp, j, list: [] }); grp.get(k).list.push(`${at}${god}`);
      }
      if (grp.size) hadG = true;
      for (const { gp, j, list } of grp.values()) out.push(DD.todoGrpLine.replace('{w}', WHEN[kind]).replace('{list}', [...new Set(list)].join('、')).replace('{j}', j === 'fav' ? '喜用' : '忌神').replace('{act}', DD.todoGrp[gp][j]));
      const day = chart.pillars[2];
      if (c === '感情' && day) { const r = B.zhiRel(gz[1], day.zhi); if (r) out.push(DD.todoRel[r].replace('{w}', WHEN[kind]).replace('{z}', gz[1]).replace('{d}', day.zhi)); }
    }
    if (!hadG) for (const gp of { 工作: ['官殺'], 財務: ['財'], 人際: ['比劫'], 自我: ['印', '食傷'] }[c] || []) {
      const j = B.judgeOf(chart, { 比劫: '比肩', 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' }[gp]);
      if (j !== 'mid') { out.push(DD.todoNatLine.replace('{grp}', gp).replace('{j}', j === 'fav' ? '喜用' : '忌神').replace('{act}', DD.todoGrp[gp][j])); break; }
    }
    return out.length ? out.join('') : DD.todo[c][ty];
  };
  const deepB = (cats, kind, y, dy = null, pgz = null) => {
    const tally = kind === '流年' && y ? monthTally(y) : dy ? gzTally(Array.from({ length: dy.endYear - dy.startYear + 1 }, (_, i) => { const yy = dy.startYear + i; return { y: yy, gz: B.GANS[(yy + 56) % 10] + B.ZHIS[(yy + 56) % 12] }; })) : null;
    const sets = tally ? rhythmSets(tally) : null, gz = pgz || (dy ? dy.gz : kind === '流年' && y ? B.GANS[(y + 56) % 10] + B.ZHIS[(y + 56) % 12] : null);
    for (const c of cats) {
      const items = c._t || [];
      delete c._t;
      if (c.flat) { c.paras = [...c.paras, `${DD.bgLabel}：${bgB(c.key)}`, ...(tally ? [`${dy ? DD.rhythmYLabel : DD.rhythmLabel}：${rhythmB(c.key, tally, !!dy, sets)}`] : []), `${DD.todoLabel}：${todoB(c.key, { kind, sets, gz, ty: 'mid' })}`]; continue; }
      const pos = items.filter((x) => x.tone > 0), neg = items.filter((x) => x.tone < 0);
      const ty = pos.length && neg.length ? 'both' : pos.length ? 'pos' : neg.length ? 'neg' : 'mid';
      const head = DD[(ty === "both" ? pos[0] && neg[0] && gistB(pos[0].x, 1) && gistB(neg[0].x, -1) : ty === "mid" || gistB((pos[0] || neg[0]).x, ty === "pos" ? 1 : -1)) ? "sum" : "sumNoG"][ty].replace('{w}', WHEN[kind]).replace('{a}', DD.area[c.key]).replace('{g}', pos[0] ? gistB(pos[0].x, 1) : neg[0] ? gistB(neg[0].x, -1) : '').replace('{n}', neg[0] ? gistB(neg[0].x, -1) : '');
      // 流年：這幾年的大運如果也落在這一類，寫一句底色
      const dp = kind === '流年' && y ? dayunPart(y) : null, dg = dp ? (dp.front ? dp.d.stemGod : dp.d.branchGod) : null;
      const dyl = dg && G2CAT[B.GROUP[dg]] === c.key ? DD.dyLine.replace('{gz}', dp.d.gz).replace('{half}', dp.half).replace('{god}', dg).replace('{j}', DD.jWord[B.judgeOf(chart, dg)].replace(/（.*）/, '')).replace('{a}', DD.area[c.key]).replace('{tw}', DD.dyTone[B.judgeOf(chart, dg)]) : '';
      // 結論已經寫了的半句，下面的段落不再講一次
      const gs = [pos[0] && gistB(pos[0].x, 1), neg[0] && gistB(neg[0].x, -1)].filter((g) => g && g.length >= 6 && head.includes(g));
      const cut = (t) => gs.flatMap((g) => [g, g.replace(/^(三合|半合).的力量/, '這股力量')]).reduce((a, g) => a.replace(`，${g}。`, '。').replace(`${g}，`, '').replace(`。${g}。`, '。'), t);
      c.paras = c.paras.map((t) => (typeof t === 'string' ? cut(t) : t)).filter((t) => typeof t !== 'string' || t.replace(/^[^：]*：/, '').trim());
      const th = c.key === '健康' ? tiaoLine(kind === '流年' && y ? B.GANS[(y + 56) % 10] + B.ZHIS[(y + 56) % 12] : dy ? dy.gz : null, WHEN[kind]) : '';
      c.paras = [head, `${DD.bgLabel}：${bgB(c.key)}`, ...(dyl ? [dyl] : []), ...(th ? [th] : []), ...c.paras, ...(tally ? [`${dy ? DD.rhythmYLabel : DD.rhythmLabel}：${rhythmB(c.key, tally, !!dy, sets)}`] : []), `${DD.todoLabel}：${todoB(c.key, { kind, sets, gz, ty })}`];
    }
    return cats;
  };


  // ---- 白話段落（新寫法）：術語和原本的段落收進「時間與依據」 ----
  const AREA = { 感情: '感情', 工作: '工作', 財務: '錢', 人際: '人際', 健康: '作息和體力', 自我: '自己' };
  const AREA_BOX = (c) => ({ 財務: '錢', 自我: '自己的狀態' }[c] || AREA[c]);
  /** 感情、財務：同一組十神再分是哪一個十神（正財、偏財……），說法跟著換 */
  const ovl = (a, b) => { const bg = new Set([...a].slice(0, -1).map((ch, i) => ch + a[i + 1])); return [...bg].filter((z) => b.includes(z)).length / Math.max(1, bg.size); };
  const bzCompose = (c, god, sg, base) => {
    const f = god && BZ.godFlavor[c]?.[god]?.[sg > 0 ? 'fav' : 'unfav']; if (!f || (!base && !f.tm)) return base;
    return { ...(base || {}), tm: f.tm || base.tm, th: f.how, lk: f.lk ? [f.lk, ...(f.why ? [f.why] : []), ...(f.lk2 ? [f.lk2] : [])] : [`${f.how}。`, base.lk[0]], ...(f.lk && f.lk2 ? { lkOrd: true } : {}), sg: f.sg || base.sg, dd: [`${f.ds}。`, ...(f.dd2 ? [f.dd2] : [])], tn: `${f.how}，${f.ds}`, god };
  };
  const YREL = { 財務: ['比劫', '食傷'], 感情: ['財', '官殺', '比劫', '食傷'], 工作: ['印', '食傷', '財'], 人際: ['印', '食傷'], 健康: ['食傷', '官殺', '比劫', '印', '財'], 自我: ['比劫', '財'] };
  const bzFacts = (gz, kind, wins, ords = []) => {
    const midG = [], out = [], put = (c, key, w, win, sg, god) => { const card = bzCompose(c, god, sg, BZ[key]), o = ords[wins.indexOf(win)]; if (card) out.push({ c, key, card, w, win, sg, god, ...(win && o ? { ord: o[0], r: o } : {}) }); };
    const sgd = B.tenGod(chart.dm, gz[0]), bgd = B.tenGod(chart.dm, B.HIDE[gz[1]][0]);
    const j0 = B.judgeOf(chart, sgd), j1 = zhiJ({ god: bgd, ch: gz[1] });
    const gods = [[sgd, j0, 2, wins[0]], [bgd, j1, 1, wins[1]]];
    for (const [god, j, w, win] of gods) { const g = B.GROUP[god]; if (j !== 'mid') put(G2CAT[g], `${G2CAT[g]}|${g}|${j}`, w, win, j === 'fav' ? 1 : -1, god); }
    if (kind !== '流年' && gods.some(([god]) => B.GROUP[god] === '食傷') && B.judgeOf(chart, '正官') === 'unfav') put('工作', '工作|shiguan|unfav', kind === '流年' ? 1.0 : 1.9, '', -1);
    const gd = gender();
    if (gd === '男' || gd === '女') {
      const spg = gd === '女' ? '官殺' : '財', cg = gd === '女' ? '食傷' : '比劫';
      const sp = gods.find(([god, j]) => B.GROUP[god] === spg && j !== 'mid');
      if (sp) put('感情', `感情|spouse|${sp[1]}`, 1.5, sp[3], sp[1] === 'fav' ? 1 : -1, sp[0]);
      const cl = gods.find(([god]) => B.GROUP[god] === cg);
      if (cl) put('感情', '感情|clash|unfav', 1, cl[3], -1, cl[0]);
    }
    // 流年：今年的天干、地支十神對錢和感情的影響
    // 流年：今年的十神只落在跟它有關的幾類（比劫奪財、食傷生財、印和食傷影響工作方式……），各類才不會都從同一個十神推出來
    if (kind === '流年') for (const [god, j, w, win] of gods) {
      if (j === 'mid') { midG.push([god, w, win]); continue; }
      for (const c of ['財務', '感情', '工作', '人際', '健康', '自我']) { if (c === '感情' && gd !== '男' && gd !== '女') continue; if (out.some((f) => f.c === c && f.god === god)) continue; put(c, `${c}|g|${god}|${j}`, !YREL[c].includes(B.GROUP[god]) ? 0.25 : w === 2 ? 1.3 : 0.8, win, j === 'fav' ? 1 : -1, god); }
    }
    if (B.shenshaOf(chart, gz[1]).includes('桃花')) put('感情', '感情|peach|fav', 0.5, '', 1);
    // 哪一類完全沒有今年的事，才借用今年其他的十神，說法還是照那一類寫
    if (kind === '流年') for (const c of ['財務', '感情', '工作', '人際', '健康', '自我']) { if ((c === '感情' && gd !== '男' && gd !== '女') || out.some((f) => f.c === c)) continue; for (const [god, j, w, win] of gods) if (j !== 'mid' && !out.some((f) => f.c === c && f.god === god)) put(c, `${c}|g|${god}|${j}`, w === 2 ? 1.0 : 0.6, win, j === 'fav' ? 1 : -1, god); }
    // 流年：喜忌不明顯的十神，只在那一類沒有別的事時寫，說法放輕
    if (kind === '流年') for (const c of ['財務', '感情', '工作', '人際', '健康', '自我']) { if ((c === '感情' && gd !== '男' && gd !== '女') || out.some((f) => f.c === c)) continue; for (const [god, w, win] of [...midG].sort((p, q) => YREL[c].includes(B.GROUP[q[0]]) - YREL[c].includes(B.GROUP[p[0]]))) { put(c, `${c}|g|${god}|mid`, w === 2 ? 0.5 : 0.4, win, 1, god); const f = out.at(-1); if (f?.god === god && f.c === c) f.card = { ...f.card, mid: true }; } }
    if (j0 === 'unfav' && j1 === 'unfav') put('健康', '健康|both|unfav', kind === '流年' ? 0.7 : 1.5, '', -1);
    if (j0 === 'fav' && j1 === 'fav') put('健康', '健康|both|fav', kind === '流年' ? 0.7 : 1.5, '', 1);
    if (chart.strength === 'weak' && !chart.special && gods.some(([god, j]) => B.GROUP[god] === '官殺' && j === 'unfav')) put('健康', '健康|pressure|unfav', 1, '', -1);
    for (const r of B.relations(chart, gz)) {
      if (['chong', 'he', 'xing', 'hai'].includes(r.kind)) {
        const sg = r.kind === 'chong' ? (relSide('chong', r.p) === 'pos' ? 1 : -1) : r.kind === 'he' ? (relSide('he', r.p) === 'pos' ? 1 : 0) : -1;
        if (r.kind === 'he' && !sg) continue;
        const c = r.pos === 'day' ? '感情' : r.pos === 'year' ? '人際' : '工作';
        put(c, `${c}|${r.kind === 'chong' && sg > 0 ? 'chongp' : r.kind}|${r.pos}`, r.pos === 'day' ? 2 : 1, wins[1], sg);
        if (r.pos === 'day' && r.kind !== 'he' && sg < 0) put('健康', '健康|day|unfav', 1, wins[1], -1);
      }
      if (r.kind === 'sanhe' || r.kind === 'banhe') {
        const j = B.judgeOf(chart, r.group === '比劫' ? '比肩' : ({ 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[r.group]);
        if (j !== 'mid') put(G2CAT[r.group], `${G2CAT[r.group]}|${r.group}|${j}`, r.kind === 'sanhe' ? 1 : 0.5, '', j === 'fav' ? 1 : -1);
      }
    }
    if (kind !== '流月') for (const x of B.gejuFlowText(chart, gz, t.gejuFlow, WHEN[kind])) { const tn = gjTone(x); if (tn) put('工作', `工作|geju|${tn > 0 ? 'fav' : 'unfav'}`, 1, '', tn); }
    // 同一張卡只留分量最重的一次
    const seen = new Map();
    for (const f of out) { const k = f.god ? `${f.key}|${f.god}` : f.key, o = seen.get(k); if (!o || o.w < f.w) seen.set(k, f); }
    const gk = new Set([...seen.values()].filter((f) => f.god).map((f) => f.key));
    return [...seen.values()].filter((f) => f.god || !gk.has(f.key));
  };
  const evKey = (c, why, sg) => {
    const m = why.match(/^(?:天干|地支)(.{2})$/);
    if (m && B.GROUP[m[1]]) return `${c}|${B.GROUP[m[1]]}|${sg > 0 ? 'fav' : 'unfav'}`;
    if (/沖日支$/.test(why)) return sg > 0 ? '感情|chongp|day' : '感情|chong|day';
    if (/合日支$/.test(why)) return '感情|he|day';
    if (/都是喜用/.test(why)) return '健康|both|fav';
    if (/都是忌神/.test(why)) return '健康|both|unfav';
    return null;
  };
  // 每年各月的十神都差不多：流年頁只寫跟今年（或大運）同一個十神的那幾個月
  const brGod = (x, c, sg, yGods) => { const w = x.v[c].why.find(([n]) => Math.sign(n) === sg)?.[1] || '', m = w.match(/^地支(.{2})$/); return !!m && !yGods.includes(m[1]); };
  const x0day = (x, c, sg) => /[沖合]日支$/.test(x.v[c].why.find(([n]) => Math.sign(n) === sg)?.[1] || '');
  const mLab = (d, y) => `${y && d.getFullYear() !== y ? `${d.getFullYear()}/` : ''}${md(d)} 起的那個月`;
  const tallyEvs = (tally, c, y, noDay = false, yGods = null) => tally.map((x) => ({ x, v: x.v[c].v })).filter((o) => Math.abs(o.v) >= 1 && !(noDay && x0day(o.x, c, Math.sign(o.v))) && !(yGods && brGod(o.x, c, Math.sign(o.v), yGods))).sort((p, q) => Math.abs(q.v) - Math.abs(p.v)).slice(0, 3)
    .map(({ x, v }) => { const sg = Math.sign(v), why = x.v[c].why.find(([n]) => Math.sign(n) === sg)?.[1] || '', card = BZ[evKey(c, why, sg)]; if (!card) return null;
      const ord = x.m.start ? +x.m.start : x.m.y, gd = why.match(/^(?:天干|地支)(.{2})$/)?.[1], f = gd && BZ.godFlavor[c]?.[gd]?.[sg > 0 ? 'fav' : 'unfav'];
      return { label: x.m.start ? mLab(x.m.start, y) : `${x.m.y} 年`, alt: f ? `${f.how}，${f.ds}` : '', lk: f?.lk, t: f ? ((y || 0) % 2 && f.lk ? `${f.lk.replace(/。$/, '')}，${f.ds}` : `${f.how}，${f.ds}`) : (y || 0) % 2 && card.th && card.dd?.[0] ? `${card.th}，${card.dd[0].replace(/。$/, '')}` : card.tn, sg, ord, r: [ord, ord], v }; }).filter(Boolean);
  const BZTERM = /[比劫食傷財官殺印]星|正財|偏財|正官|七殺|正印|偏印|比肩|劫財|食神|傷官|喜用|忌神|天干|地支|大運|流年|流月|格局|[日月年時]支|三合|半合|[沖刑]|本命|神煞|桃花/;
  const bzQuiet = (c, Y) => (SCQ[c] || '{W}這一塊沒有特別的事，照平常的步調就好。').replace('{W}', Y);
  const bzRewrite = (cats, kind, gz, { tally = null, seed = 0, Y = WHEN[kind], wins = HALF[kind], y = null, ords = [] } = {}) => {
    const yFacts = (gz1, y1, ords1) => { const facts = bzFacts(gz1, kind, wins, ords1); const dp = kind === '流年' && y1 ? dayunPart(y1) : null; if (dp) {
      const god = dp.front ? dp.d.stemGod : dp.d.branchGod, j = dp.front ? B.judgeOf(chart, god) : zhiJ({ god, ch: dp.d.zhi }), g = B.GROUP[god], key = `${G2CAT[g]}|${g}|${j}`;
      if (j !== 'mid' && BZ[key] && !facts.some((f) => f.key === key)) facts.push({ c: G2CAT[g], key, card: bzCompose(G2CAT[g], god, j === 'fav' ? 1 : -1, BZ[key]), w: facts.some((f) => f.c === G2CAT[g]) ? 0.6 : 1.2, win: '', sg: j === 'fav' ? 1 : -1, god });
      const gd1 = gender(), spg = gd1 === '女' ? '官殺' : gd1 === '男' ? '財' : '', sk = `感情|spouse|${j}`;
      if (spg && g === spg && j !== 'mid' && BZ[sk] && !facts.some((f) => f.c === '感情' && /spouse/.test(f.key))) facts.push({ c: '感情', key: sk, card: bzCompose('感情', god, j === 'fav' ? 1 : -1, BZ[sk]), w: 0.9, win: '', sg: j === 'fav' ? 1 : -1, god });
    } return facts; };
    const facts = yFacts(gz, y, ords), dp = kind === '流年' && y ? dayunPart(y) : null;
    // 相鄰兩年同一類不寫同一個課題
    const gzOf = (yy) => B.GANS[(yy - 4) % 10] + B.ZHIS[(yy - 4) % 12];
    // 同一個十神最多當兩類的主題：照跟那一類的關係排（比劫先人際、再財務……），其他類改用自己的事
    const RANK = { 比劫: ['人際', '財務', '自我', '感情', '健康'], 印: ['自我', '工作', '人際'], 食傷: ['自我', '財務', '工作', '人際', '感情', '健康'], 財: ['財務', '感情', '工作'], 官殺: ['工作', '感情', '健康'] };
    const catFacts = (all, ck) => {
      let fs = all.filter((f) => f.c === ck);
      const ok = (god) => new Set((RANK[B.GROUP[god]] || []).filter((cc) => all.some((x) => x.c === cc && x.god === god)).slice(0, 2)).has(ck);
      const bad = (f) => f.god && /\|g\|/.test(f.key) && !ok(f.god);
      if (fs.some(bad) && fs.some((f) => !bad(f))) fs = fs.map((f) => (bad(f) ? { ...f, w: 0.3 } : f));
      return fs;
    };
    const thOf = (fs) => { const srt = [...fs].sort((p, q) => q.w - p.w), nT = srt.find((f) => f.sg < 0); return nT && nT.w >= 0.55 * srt[0].w ? nT : srt[0]; };
    const ordsOf = (yy) => { const m = months(yy); return [[+m[0].start, +m[5].start], [+m[6].start, +m[11].start]]; };
    const pY = kind === '流年' && y ? [yFacts(gzOf(y - 1), y - 1, ordsOf(y - 1)), yFacts(gzOf(y + 1), y + 1, ordsOf(y + 1))] : null;
    // 相鄰兩年同一類不寫同一個課題：雙數年照自己的課題寫，單數年避開前後兩年的課題（前後兩年都是雙數年，不會再換）
    const rawTm = (fs0, c) => thOf(catFacts(fs0, c))?.card.tm;
    let pY2 = null;
    const shownTm = (c) => { if (y % 2 === 0) { const a = rawTm(pY[0], c); if (!a || a !== rawTm(facts, c)) return new Set(); pY2 ||= yFacts(gzOf(y - 2), y - 2, ordsOf(y - 2)); const S = new Set([rawTm(pY2, c), a]); if (!catFacts(pY[0], c).every((f) => S.has(f.card.tm))) return new Set(); const st = new Set([a]); st.prev = a; return st; } const a = thOf(catFacts(pY[0], c))?.card.tm, z = thOf(catFacts(pY[1], c))?.card.tm; const st = new Set([a, z].filter(Boolean)); st.prev = a; return st; };
    const page = { i: 0, seed: seed % 4, tpl: new Set() };
    for (const c of cats) {
      const old = (c.paras || []).filter((x) => typeof x === 'string' && x.trim());
      let fs = catFacts(facts, c.key);
      if (pY && fs.length) {
        const pT = shownTm(c.key), t0 = thOf(fs), pl = new Set(pY[0].filter((f) => f.c === c.key).flatMap((f) => f.card.lk || []));
        fs = fs.map((f) => { const lk = (f.card.lk || []).filter((q) => !pl.has(q)); return lk.length < f.card.lk.length ? { ...f, card: { ...f.card, lk: lk.length ? lk : f.card.lk.slice(0, 1) } } : f; });
        if (pT.has(t0.card.tm)) { const r0 = fs.filter((f) => !pT.has(f.card.tm)), rest = r0.some((f) => f.w > 0.3) ? r0.filter((f) => f.w > 0.3) : r0; fs = rest.length ? [...rest.map((f) => ({ ...f, w: f.w + 2 })), ...fs.filter((f) => pT.has(f.card.tm)).map((f) => ({ ...f, w: 0.3 }))] : pT.prev !== t0.card.tm ? fs : fs.map((f) => (f.card.tm === t0.card.tm ? { ...f, card: { ...f.card, open: '{a}方面，{Y}跟前一年一樣要{tm}。', sg: '' } } : f)); }
      }
      const dayY = facts.some((f) => /\|(chong|chongp|he|xing|hai)\|day$/.test(f.key)), evs = tally ? tallyEvs(tally, c.key, y, kind === '流年' && !dayY, kind === '流年' ? [B.tenGod(chart.dm, gz[0]), B.tenGod(chart.dm, B.HIDE[gz[1]][0]), ...(dp ? [dp.d.stemGod, dp.d.branchGod] : [])] : null) : [];
      if (!fs.length && !evs.length) { const o0 = (old[0] || '').split('。')[0]; const a1 = c.key === '財務' ? '錢的事' : AREA_BOX(c.key); const HD = [`${Y}${a1}稍微費力，但沒有特別集中的時候，步調放慢一點、別把事情排太滿就好。`, `${a1}在${Y}會比平常多花一點力氣，不過沒有哪一段特別難，照自己的節奏慢慢來。`, `${Y}${a1}要多花一點心思，但起伏不大，事情一件一件處理就好。`], SM = [`${Y}${a1}偏順，沒有特別要注意的時候，想做的事照自己的步調推進就好。`, `${a1}在${Y}整體偏順，想推的事可以照計畫往前走。`, `${Y}${a1}走得比較順，沒有特別卡的時候，可以多做一點想做的事。`];
        const rotP = (arr, tag) => { for (let i = 0; i < arr.length; i++) { const k = (page.seed + i) % arr.length; if (!page.tpl.has(tag + k)) { page.tpl.add(tag + k); return arr[k]; } } return arr[0]; };
        c.paras = [!c.flat && /費力|吃力/.test(o0) ? spG(rotP(HD, 'hd')) : !c.flat && /順/.test(o0) ? spG(rotP(SM, 'sm')) : bzQuiet(c.key, Y)]; }
      else if (!fs.length) { const u = kind === '大運' ? '幾年' : '幾個月', a = c.key === '財務' ? '錢的事' : AREA_BOX(c.key);
        const a0 = AREA[c.key], opts = [`${a}在${Y}沒有長時間的大變化，比較值得注意的是幾個時間點。`, `${Y}${a}整體平平，起伏集中在下面${u}。`, `${a}大部分時間照平常走，${Y}只有${u}比較不一樣。`, `${a0}方面，${Y}沒有貫穿整段的主題，重點在幾個時間點。`];
        const rot = [...opts.keys()].map((i) => (i + page.seed) % opts.length), pi = rot.find((i) => !page.tpl.has('q' + i)) ?? 0; page.tpl.add('q' + pi); const pick = opts[pi];
        c.paras = [spG(pick), ...proseGen(a, Y, [], evs, page)]; }
      else {
        const dg = dp && (dp.front ? dp.d.stemGod : dp.d.branchGod), srt = [...fs].sort((p, q) => q.w - p.w), nT = srt.find((f) => f.sg < 0), th0 = nT && nT.w >= 0.55 * srt[0].w ? nT : srt[0];
        if (pY) { const g1 = gzOf(y - 1), dp1 = dayunPart(y - 1), pe = new Set(tallyEvs(monthTally(y - 1), c.key, y - 1, true, [B.tenGod(chart.dm, g1[0]), B.tenGod(chart.dm, B.HIDE[g1[1]][0]), ...(dp1 ? [dp1.d.stemGod, dp1.d.branchGod] : [])]).map((e) => e.label + e.t)); for (let i = evs.length - 1; i >= 0; i--) if (pe.has(evs[i].label + evs[i].t)) evs.splice(i, 1); }
        for (let i = evs.length - 1; i >= 0; i--) { const f1 = fs.find((f) => f !== th0 && f.card.th && evs[i].t.startsWith(f.card.th + '，')); if (f1 && f1.win && f1.win !== th0?.win && !(evs[i].sg && f1.sg && evs[i].sg !== f1.sg) && !evs.some((e, j) => j !== i && /^(前面說的|這個月最容易遇到前面說的)/.test(e.t))) evs[i].t = `前面說的${f1.win}情況會更明顯，${evs[i].t.slice(f1.card.th.length + 1)}`; else if (f1) evs.splice(i, 1); }
        for (const e of evs) if (e.lk && fs.some((f) => (f.card.lk || []).includes(e.lk))) e.t = e.alt;
        // 流年只寫真的有轉折的月份：特別強的月，或跟這一類全年的方向相反的月，最多兩個
        if (kind === '流年') { const keep = evs.filter((e) => Math.abs(e.v) >= 2 || (th0 && e.sg && e.sg !== th0.sg)).slice(0, 2); evs.splice(0, evs.length, ...keep); }
        // 月份跟主題是同一件事：方向相同就具體說那個月會遇到什麼；方向相反（不該發生）就不寫
        for (let i = evs.length - 1; i >= 0; i--) { const e = evs[i]; if (!(th0?.card.th && e.t.startsWith(th0.card.th + '，'))) continue; if (e.sg && th0.sg && e.sg !== th0.sg) { evs.splice(i, 1); continue; }
          e.t = `${th0.card.sg ? `${th0.sg > 0 ? '前面說的好事在這個月最明顯' : '前面說的情況這個月最容易出現'}，像是${th0.card.sg}` : '前面說的情況會更明顯'}，${e.t.slice(th0.card.th.length + 1)}`; }
        const tie0 = (c.key === '感情' || c.key === '財務') && dg && th0?.god === dg ? (th0.sg < 0 ? '這也是這幾年一直要面對的事，今年特別明顯。' : '這也是這幾年比較順的地方，今年特別順。') : '', tie = page.tpl.has(tie0) ? '' : (page.tpl.add(tie0), tie0);
        c.paras = proseGen(AREA[c.key], Y, fs, evs, page, tie ? { ctx: tie } : {});
      }
      c.basis = [{ when: '依據', lines: dedupBasis(old.map(strip), (c.paras || []).join('')) }];
      c.n = old.length;
      c.flat = false;
    }
    return facts;
  };
  /** 流月重點框加長：這個月哪一類最順、最費力（照月干支的十神），和太歲的沖合 */
  const monthMore = (p) => {
    const [x] = gzTally([p.raw]), tot = CATS.reduce((a, c) => a + x.v[c].v, 0), ys = yearScore(yearOf(p.raw));
    const out = ys?.level ? [DD.mMain.replace('{yg}', p.raw.yearGz).replace('{yl}', ys.level.name).replace('{gz}', p.raw.gz).replace('{self}', DD.mSelf[tot > 0 ? 'pos' : tot < 0 ? 'neg' : 'mid'])] : [];
    const mz = p.raw.gz[1], yz = p.raw.yearGz[1], r = B.zhiRel(mz, yz);
    if (r === 'chong' || r === 'he') out.push(DD.mTai[r].replace('{mz}', mz).replace('{yz}', yz));
    return out;
  };
  /** 流年重點框加長：大運底色、格局、最該把握和留意的月份 */
  const yearMore = (y, ms) => {
    const dp = dayunPart(y), G = B.gejuFlowState(chart, B.GANS[(y + 56) % 10] + B.ZHIS[(y + 56) % 12]);
    const gj = G && DD.gejuY[G.k] ? DD.gejuY[G.k] : '';
    const main = dp ? DD.sumMain.replace('{dy}', dp.d.gz).replace('{half}', dp.half).replace('{lv}', dp.level.name).replace('{geju}', gj) : DD.sumNoDy.replace('{geju}', gj);
    const ygz = B.GANS[(y + 56) % 10] + B.ZHIS[(y + 56) % 12];
    let rel = '';
    if (dp) {
      const dz = dp.d.gz, zr = B.zhiRel(ygz[1], dz[1]), ke = (a, b) => (B_EL.indexOf(B.element(a)) + 2) % 5 === B_EL.indexOf(B.element(b));
      rel = ygz === dz ? DD.dyRel.fuyin : zr === 'chong' && (ke(ygz[0], dz[0]) || ke(dz[0], ygz[0])) ? DD.dyRel.tkdc : zr ? DD.dyRel[zr] : '';
      rel = rel.replace('{gz}', ygz).replace('{dgz}', dz).replace('{yz}', ygz[1]).replace('{dz}', dz[1]);
    }
    const tl = monthTally(y), sets = rhythmSets(tl);
    // 標的類別只用「每個月的節奏」裡也列了這個月的那一類
    const topC = (i, sg) => CATS.filter((c) => (sg > 0 ? sets[c].P : sets[c].N).some((x) => x === tl[i])).sort((a, z) => (tl[i].v[z].v - tl[i].v[a].v) * sg)[0];
    const lab = (x, sg) => { const tc = topC(x.i, sg); return `${x.p.raw.gz}月（${md(x.p.start)} 起${tc ? `，${DD.area[tc]}` : ''}）`; };
    const arr = ms.map((p, i) => ({ p, i })).filter((x) => x.p.level);
    const good = arr.filter((x) => x.p.level.dots >= 4).sort((a, z) => z.p.score - a.p.score).slice(0, 2).sort((a, z) => a.i - z.i);
    const bad = arr.filter((x) => x.p.level.dots <= 2).sort((a, z) => a.p.score - z.p.score).slice(0, 2).sort((a, z) => a.i - z.i);
    const key = good.length && bad.length ? DD.sumKey.replace('{p}', good.map((x) => lab(x, 1)).join('和')).replace('{n}', bad.map((x) => lab(x, -1)).join('和')) : good.length ? DD.sumKeyP.replace('{p}', good.map((x) => lab(x, 1)).join('和')) : bad.length ? DD.sumKeyN.replace('{n}', bad.map((x) => lab(x, -1)).join('和')) : '';
    return [main + rel, key].filter(Boolean);
  };
  /** 一組干支（流年或流月）的解讀：開頭的底色、六類、最後的補充。kind = '流年' | '流月' */
  function paras(s, kind, { yearGz, y } = {}) {
    const base = [], tail = [];
    relSaid = new Set();
    const bag = catBag();
    const main = B.HIDE[s.zhi][0];
    const j0 = B.judgeOf(chart, s.stemGod), j1 = B.judgeOf(chart, s.branchGod), jz = B.zhiJudge(chart, s.zhi);
    const g0 = B.GROUP[s.stemGod], g1 = B.GROUP[s.branchGod];
    const tag = (j) => (j === 'mid' ? '' : `（${TAG[j]}）`);
    const when = WHEN[kind];
    base.push(`${s.gz}${kind === '流年' ? '年' : '月'}：天干${s.gan}是${s.stemGod}${tag(j0)}，地支${s.zhi}的本氣${main}是${s.branchGod}${tag(j1)}。${jz !== j1 ? hideLine(s.zhi, jz) : ''}`);
    const oc = (g, j) => (t.outcome[g][j] || '').replace('：', '，');
    if (kind === '流年') {
      base.push(`對你來說：${B.whyText(chart, g0, t)}`);
      base.push(j0 === jz ? `今年的底色：上下半年都${t.half[j0]}。` : `今年的底色：上半年偏重天干${s.stemGod}，${t.half[j0]}；下半年偏重地支${s.zhi}，${t.half[jz]}。`);
    }
    const gods = [{ god: s.stemGod, at: '天干', ch: s.gan }, { god: s.branchGod, at: '地支', ch: s.zhi }];
    const rels = B.relations(chart, s.gz);
    loveInto(bag, kind, s.gz, gods, rels);
    // 天干、地支的十神各歸到它的那一類
    bag.add(G2CAT[g0], `天干的${s.stemGod}：${when}${t.come[g0]}${g1 === g0 ? oc(g1, j1) : ''}`, TJ(j0));
    if (g1 !== g0) bag.add(G2CAT[g1], `地支的${s.branchGod}：${when}${t.come[g1]}${oc(g1, j1)}`, TJ(j1));
    if (kind === '流年') {
      for (const x of B.gejuFlowText(chart, s.gz, t.gejuFlow, '今年')) bag.add('工作', x, gjTone(x));
      const G = B.gejuFlowState(chart, s.gz)?.k, lv = sideOf(s.level);
      if (G === 'xiang' && lv === 'unfav') bag.add('工作', t.gejuFlow.xiangLow.replace('{lv}', s.level.name));
      if (G === 'po' && lv === 'fav') bag.add('工作', t.gejuFlow.poHigh.replace('{lv}', s.level.name));
    }
    const trig = new Set([G2CAT[g0], G2CAT[g1]]);
    for (const r of rels) {
      if (r.pos === 'day') continue;
      const c = r.kind === 'sanhe' || r.kind === 'banhe' ? G2CAT[r.group] : POS2CAT[r.pos];
      trig.add(c);
      if (r.kind === 'fuyin') bag.add(c, `${kind}${t.fuyin[r.pos]}`, -1);
      if (r.kind === 'chong') bag.add(c, `${s.zhi}沖你的${ZPOS[r.pos]}${r.p.zhi}：${def(relKey(r))}${t.chongPos[r.pos]}${relEffect('chong', r.p)}`, relSide('chong', r.p) === 'pos' ? 1 : -1);
      if (r.kind === 'he') bag.add(c, `${s.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}六合：${def(relKey(r))}${t.hePos[r.pos]}${relEffect('he', r.p)}`, relSide('he', r.p) === 'pos' ? 1 : 0);
      if (r.kind === 'ganhe') bag.add(c, `${s.gan}合你的${GPOS[r.pos]}${r.p.gan}：${def(relKey(r))}${after(t.ganHe[r.pos])}`);
      if (r.kind === 'xing') bag.add(c, `${s.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}${r.name === '自刑' ? '自刑' : `相刑（${r.name}）`}：${def(relKey(r))}${t.xingPos[r.pos]}`, -1);
      if (r.kind === 'hai') bag.add(c, `${s.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}相害：${def(relKey(r))}${t.haiPos[r.pos]}`, -1);
      if (r.kind === 'sanhe' || r.kind === 'banhe') {
        const j = B.judgeOf(chart, r.group === '比劫' ? '比肩' : ({ 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[r.group]);
        bag.add(c, `${s.zhi}和你命盤的${r.ps.map((p) => p.zhi).join('、')}${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}：${def(relKey(r))}${r.el}對你是${r.group}${tag(j)}，${t.heEffect[j].replace('{g}', r.group)}`, TJ(j));
        if (r.ps.some((p) => p.key === 'day') || chart.pillars[2]?.zhi === s.zhi) bag.add('感情', dayHe(s.zhi, r, j), TJ(j));
      }
    }
    // 工作、錢、人際的生活面：流年都寫；流月只寫這個月有動到的那一類
    const a = t.areas[s.stemGod][j0];
    for (const [k, c] of [['工作', '工作'], ['錢', '財務'], ['人際', '人際']]) if (kind === '流年' || trig.has(c)) bag.add(c, `受${s.stemGod}影響，${a[k]}`, TJ(j0));
    for (const star of B.shenshaOf(chart, s.zhi)) if (star !== '桃花') bag.add(STAR2CAT[star], `${when}地支${s.zhi}${t.starFlow[star]}`, star === '天乙貴人' || star === '文昌' ? 1 : 0);
    healthInto(bag, kind, gods, rels);
    if (kind === '流月' && yearGz) {
      const rel = B.zhiRel(s.zhi, yearGz[1]);
      if (rel) base.push(t.taisui[rel]);
      const yg = B.GROUP[B.tenGod(chart.dm, yearGz[0])];
      if (yg === g0) base.push(t.taisui.same.replaceAll('{g}', g0));
    }
    const lf = loveFlat(kind, s.gz);
    if (!bag.has('感情')) bag.love(lf.s, lf.p, 90);
    const o = bag.out(C.by, (c) => (c === '感情' ? lf.t : flatOf(kind)(c)), { all: kind !== '流月', monthFlat: C.monthFlat });
    settle(o.cats);
    deepB(o.cats, kind, y, null, s.gz);
    o.facts = bzRewrite(o.cats, kind, s.gz, { y, ords: kind === '流年' && y ? (() => { const m = months(y); return [[+m[0].start, +m[5].start], [+m[6].start, +m[11].start]]; })() : [], Y: kind === '流年' && y && y !== new Date().getFullYear() ? `${y} 年` : WHEN[kind], tally: kind === '流年' && y ? monthTally(y) : null, seed: kind === '流年' ? y : (s.gz.charCodeAt(0) + s.gz.charCodeAt(1)) });
    if (!(gender() === '男' || gender() === '女')) o.cats[0].by = C.byNoGender;
    return { base, tail, ...o };
  }
  /** 開頭的總結：等級＋有利和要留意的兩三件事＋建議 */
  function summary(s, kind, { yearGz, y, ms } = {}) {
    const S2 = t.sum;
    const pos = [], neg = [];
    const j0 = B.judgeOf(chart, s.stemGod), j1 = zhiJ({ god: s.branchGod, ch: s.zhi });
    const g0 = B.GROUP[s.stemGod], g1 = B.GROUP[s.branchGod];
    // 每一項是 [白話, 術語]：白話寫進句子，術語集中放在後面的「依據」
    const put = (j, grp, why) => (j === 'fav' ? pos : j === 'unfav' ? neg : null)?.push([(j === 'fav' && S2.groupFav[grp]) || S2.group[grp], why, j === 'fav' ? '喜用' : '忌神']);
    if (g0 === g1 && j0 === j1) put(j0, g0, `天干地支都是${g0}`);
    else { put(j0, g0, `天干${s.stemGod}`); put(j1, g1, `地支${s.branchGod}`); }
    for (const r of B.relations(chart, s.gz)) {
      if (r.kind === 'chong') { if (relSide('chong', r.p) === 'pos') pos.push([`${S2.pos[r.pos]}的壓力鬆開`, `${s.zhi}沖${ZPOS[r.pos]}的忌神`]); else neg.push([S2.pos[r.pos], `${s.zhi}沖${ZPOS[r.pos]}`]); }
      if (r.kind === 'he' && relSide('he', r.p) === 'pos') pos.push([S2.pos[r.pos], `${s.zhi}合${ZPOS[r.pos]}`]);
      if (r.kind === 'fuyin') neg.push(['舊事重來', `伏吟${ZPOS[r.pos].replace('支', '柱')}`]);
      if (r.kind === 'xing' || r.kind === 'hai') neg.push([S2.pos[r.pos], `${s.zhi}${r.kind === 'xing' ? '刑' : '害'}${ZPOS[r.pos]}`]);
      if (r.kind === 'sanhe' || r.kind === 'banhe') {
        const j = chart.fav.includes(r.group) ? 'fav' : chart.unfav.includes(r.group) ? 'unfav' : 'mid';
        put(j, r.group, `${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}`);
      }
    }
    for (const star of B.shenshaOf(chart, s.zhi)) if (S2.star[star]) pos.push(S2.star[star].replace('）', '').split('（'));
    if (kind === '流月' && yearGz && B.zhiRel(s.zhi, yearGz[1]) === 'chong') neg.push(['今年在推的事', '沖太歲']);
    let tail = '';
    const basis = [];
    if (kind === '流年' && y) {
      const dy = B.dayunAt(chart, y);
      if (dy) {
        const front = y - dy.startYear < 5;
        const god = front ? dy.stemGod : dy.branchGod;
        const dj = front ? B.judgeOf(chart, god) : zhiJ({ god, ch: dy.zhi });
        const half = y - dy.startYear < 5 ? '前五年' : '後五年';
        const dg = B.GROUP[god];
        const sw = switches.get(y);
        if (sw && !sw.late) tail = `今年 ${md(sw.date)} 前後${sw.old ? '進入下一個十年' : '開始走第一個十年'}。`;
        tail += S2.years[dg][dj];
        basis.push(`${dy.gz}大運${half}偏重${god}${dj === 'mid' ? '' : `（${dj === 'fav' ? '喜用' : '忌神'}）`}，${C.plain[dg].replace('{god}', god)}`);
        const own = sideOf(s.own), dl = sideOf(s.dy.level);
        if (own !== 'mid' || dl !== 'mid') tail += t.dayunCombo[`${dl}-${own}`];
      }
    }
    const head = `${kind === '流年' ? '今年' : '這個月'}整體${s.level.name}。`;
    // 同一件事有兩個原因時併成一項，不重複寫
    const merge = (list) => { const m = new Map(); for (const [k, w, side] of list) { if (!m.has(k)) m.set(k, { w: [] }); m.get(k).w.push(w); if (side) m.get(k).side = side; } return [...m].slice(0, 2); };
    const P = merge(pos), N = merge(neg), names = (l) => l.map(([k]) => k).join('、');
    const body = (P.length ? `比較順的是${names(P)}` : '') + (P.length && N.length ? '；' : '') + (N.length ? `要留意的是${names(N)}` : '') + (P.length || N.length ? '。' : '沒有特別強的助力或阻力。');
    basis.unshift(...[...P, ...N].map(([k, x]) => `${k}：${x.w.join('、')}${x.side ? `（${x.side}）` : ''}`));
    if (!P.length && !N.length) basis.unshift(`天干${s.stemGod}、地支${s.branchGod}，都不是特別的喜用或忌神`);
    let advice = S2.advice[s.level.name];
    // 年和月方向相反時說明落差，建議跟著改
    const dir = (lv) => (lv.dots >= 4 ? 1 : lv.dots <= 2 ? -1 : 0);
    if (kind === '流年' && ms) {
      const up = ms.filter((p) => dir(p.level) > 0).length, down = ms.filter((p) => dir(p.level) < 0).length;
      const g = dir(s.level) > 0 && down > up ? 'goodYear' : dir(s.level) < 0 && up > down ? 'badYear' : null;
      if (g) { tail += S2.gap[g].text; basis.push(S2.gap[g].basis); advice = S2.gap[g].advice; }
    }
    if (kind === '流月' && yearGz) {
      const yl = yearScore(y).level;
      if (dir(yl) * dir(s.level) < 0) tail += S2.gap[dir(s.level) < 0 ? 'downMonth' : 'upMonth'].replace('{y}', yl.name);
    }
    return { summary: head + body + tail + advice, basis: basis.join('；') };
  }
  /** 今年比較順、比較費力的月份（用節氣月開始的西曆月份標示） */
  const monthSpread = (ms) => {
    const name = (p) => `${p.start.getMonth() + 1}`;
    const good = ms.filter((p) => p.score >= 2).map(name), bad = ms.filter((p) => p.score <= -2).map(name);
    const out = [];
    if (good.length) out.push(`比較順的是 ${good.join('、')} 月`);
    if (bad.length) out.push(`比較費力的是 ${bad.join('、')} 月`);
    if (!out.length) return ['各月在這個底色上起伏不大，沒有特別順或特別費力的月份。'];
    return [`各月會在這個底色上起伏：${out.join('；')}。月份以節氣換月，大約從那個月的 4 到 8 號開始，點上面的長條可以看各月。`];
  };
  /** 今年太歲：哪個月沖太歲、哪個月合太歲 */
  const taisuiLine = (yearGz, ms) => {
    const c = ms.find((p) => B.zhiRel(p.raw.gz[1], yearGz[1]) === 'chong'), he = ms.find((p) => B.zhiRel(p.raw.gz[1], yearGz[1]) === 'he');
    return `今年的太歲是${yearGz[1]}。${c ? `${c.raw.gz}月（${c.range}）地支沖太歲，今年在推的事那個月容易被打亂，計畫要有備案` : ''}${he ? `；${he.raw.gz}月（${he.range}）六合太歲，比較好推進` : ''}。`;
  };
  /** 換大運的日子落在這個流月時，寫一句 */
  const switchIn = (p) => {
    const w = switches.get(yearOf(p.raw));
    return w && w.date >= p.start && w.date < p.end ? [t.dayunSwitch[w.old ? 'month' : 'monthFirst'].replace('{d}', md(w.date)).replace('{old}', w.old?.gz || '').replace('{gz}', w.d.gz)] : [];
  };
  const judgeName = { fav: '喜', unfav: '忌', mid: '不算喜忌' };
  const items = (s) => s.items.map((it) => ({ label: it.label + (it.kind === 'branch' ? '' : it.judge ? `（${judgeName[it.judge]}${it.xiang ? '，但也是格局的相神，只扣一半' : ''}${it.edge < 1 && it.judge !== 'mid' ? `，命盤接近身強身弱的界線，只算 ${Math.round(it.edge * 10)} 成` : ''}）` : ''), pts: it.pts }));
  return {
    id: 'bazi', name: '八字', hasChart: !!chart, chart, texts: t,
    periodsInMonth, periodAt,
    detail(p) {
      const head = `${p.raw.yearGz}年・${md(p.start)} ${p.raw.jie} 起，到 ${md(p.end)} 前`;
      if (!p.s) return { title: p.title, sub: head, paras: [`流月干支 ${p.raw.gz}。設定生日後會顯示參考等級和解讀。`], items: [], events: [] };
      const pr = paras(p.s, '流月', { yearGz: p.raw.yearGz }), old = summary(p.s, '流月', { yearGz: p.raw.yearGz, y: yearOf(p.raw) }), oldMore = monthMore(p);
      const g = boxGen(pr.facts, p.s.level, '這個月', pr.cats.flatMap((c) => c.paras || []).join(''), AREA_BOX, '', '');
      return { title: p.title, sub: head, note: t.monthNote, level: p.s.level, score: p.s.score, summary: g.s1, basis: old.basis, summaryMore: g.more, summaryFold: [old.summary, ...oldMore], ...asRead(pr, switchIn(p)), items: items(p.s), events: [] };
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
        const hv = B.dayunHalves(chart, d.gz);
        return { k, title: `${d.gz}大運`, gz: d.gz, halves: hv, startAge: d.startAge, endAge: d.endAge, years: `${d.startYear}–${d.endYear}`, ages: `虛歲 ${d.startAge}–${d.endAge}`, startYear: d.startYear, endYear: d.endYear,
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
      relSaid = new Set();
      const bag = catBag();
      paras.push(`${t.dyTheme[g0][g1]}${t.dyStage[stage].replace(/^這一步落在/, `虛歲 ${d.startAge}–${d.endAge} 歲正是`)}`);
      bag.add(G2CAT[g0], `前五年（${d.startYear}–${d.startYear + 4}）偏重天干${d.gan}，是${d.stemGod}${tg(j0)}：${t.dyGroup[g0][stage]}${fill(t.dyJudge.front[j0], { g: g0 })}`, TJ(j0));
      if (g1 === g0) bag.add(G2CAT[g1], fill(t.dySame, { zhi: d.zhi, bg: d.branchGod, g: g0 }) + (j1 !== j0 ? fill(t.dyJudge.back[j1], { g: d.branchGod }) : ''), TJ(j1));
      else bag.add(G2CAT[g1], `後五年（${d.startYear + 5}–${d.endYear}）偏重地支${d.zhi}，本氣${B.HIDE[d.zhi][0]}是${d.branchGod}${tg(j1)}：${t.dyGroup[g1][stage]}${fill(t.dyJudge.back[j1], { g: g1 })}`, TJ(j1));
      const hv = B.dayunHalves(chart, d.gz);
      paras.push(t.dyLevels.replace('{f}', hv.frontLevel.name).replace('{b}', hv.backLevel.name).replaceAll('{gan}', d.gan).replaceAll('{zhi}', d.zhi));
      const Y = t.dyYoung, yg = stage === 'young';
      const yl = (kind, pos) => Y.rel[kind].replace('{area}', Y.area[pos]);
      const gods = [{ god: d.stemGod, at: '天干', ch: d.gan }, { god: d.branchGod, at: '地支', ch: d.zhi }];
      const rels = B.relations(chart, d.gz);
      if (yg) bag.add('感情', C.young);
      else loveInto(bag, '大運', d.gz, gods, rels);
      for (const r of rels) {
        if (r.pos === 'day' && !yg) continue;
        const c = yg && r.pos === 'day' ? '自我' : r.kind === 'sanhe' || r.kind === 'banhe' ? G2CAT[r.group] : POS2CAT[r.pos];
        if (r.kind === 'fuyin') bag.add(c, `這步大運${t.fuyin[r.pos].replace(/：/, '，這十年')}`, -1);
        if (r.kind === 'chong') bag.add(c, `大運地支${d.zhi}沖你的${ZPOS[r.pos]}${r.p.zhi}：${def(relKey(r))}${yg ? yl('chong', r.pos) : t.chongPos[r.pos] + relEffect('chong', r.p)}`, relSide('chong', r.p) === 'pos' ? 1 : -1);
        if (r.kind === 'he') bag.add(c, `大運地支${d.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}六合：${def(relKey(r))}${yg ? yl('he', r.pos) : t.hePos[r.pos] + relEffect('he', r.p)}`, relSide('he', r.p) === 'pos' ? 1 : 0);
        if (r.kind === 'ganhe') bag.add(c, `大運天干${d.gan}合你的${GPOS[r.pos]}${r.p.gan}：${def(relKey(r))}${yg ? yl('ganhe', r.pos) : after(t.ganHe[r.pos])}`);
        if (r.kind === 'xing') bag.add(c, `大運地支${d.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}${r.name === '自刑' ? '自刑' : `相刑（${r.name}）`}：${def(relKey(r))}${yg ? yl('xing', r.pos) : t.xingPos[r.pos]}`, -1);
        if (r.kind === 'hai') bag.add(c, `大運地支${d.zhi}和你的${ZPOS[r.pos]}${r.p.zhi}相害：${def(relKey(r))}${yg ? yl('hai', r.pos) : t.haiPos[r.pos]}`, -1);
        if (r.kind === 'sanhe' || r.kind === 'banhe') {
          const j = B.judgeOf(chart, r.group === '比劫' ? '比肩' : ({ 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' })[r.group]);
          bag.add(c, `大運地支${d.zhi}和你命盤的${r.ps.map((p) => p.zhi).join('、')}${r.kind === 'sanhe' ? '三合' : '半合'}${r.el}：${def(relKey(r))}${r.el}對你是${r.group}${tg(j)}，${t.heEffect[j].replace('{g}', r.group)}`, TJ(j));
          if (!yg && (r.ps.some((p) => p.key === 'day') || chart.pillars[2]?.zhi === d.zhi)) bag.add('感情', dayHe(d.zhi, r, j), TJ(j));
        }
      }
      const kid = (x) => (yg ? x.replace('工作和方向上的事', '學業和方向上的事').replace('工作環境或方向', '學校環境或方向') : x);
      for (const x of B.gejuFlowText(chart, d.gz, t.gejuFlow, '這十年')) bag.add(yg ? '自我' : '工作', kid(x), gjTone(x));
      for (const star of B.shenshaOf(chart, d.zhi)) if (yg || star !== '桃花') bag.add(yg ? (star === '天乙貴人' ? '人際' : '自我') : STAR2CAT[star], `這十年地支${d.zhi}${yg ? `是你的${star}：${Y.star[star]}` : t.starFlow[star]}`);
      healthInto(bag, '大運', gods, rels);
      const lf = loveFlat('大運', d.gz);
      if (!bag.has('感情')) bag.love(lf.s, lf.p, 90);
      const co = bag.out(C.by, (c) => (c === '感情' ? lf.t : flatOf('大運')(c)), { all: true });
      settle(co.cats);
      deepB(co.cats, '大運', null, d);
      const dyTally = gzTally(Array.from({ length: d.endYear - d.startYear + 1 }, (_, i) => { const yy = d.startYear + i; return { y: yy, gz: B.GANS[(yy + 56) % 10] + B.ZHIS[(yy + 56) % 12] }; }));
      const dFacts = bzRewrite(co.cats, '大運', d.gz, { tally: dyTally, seed: d.startYear, wins: [`前五年（${d.startYear}–${d.startYear + 4} 年）`, `後五年（${d.startYear + 5}–${d.endYear} 年）`], ords: [[d.startYear, d.startYear + 4], [d.startYear + 5, d.endYear]] });
      if (!(gender() === '男' || gender() === '女')) co.cats[0].by = C.byNoGender;
      if (yg) Object.assign(co.cats[0], { single: null, partner: null, by: C.youngBy });
      const years = [];
      for (let y = d.startYear; y <= d.endYear; y++) { const gz = months(y)[0].yearGz; const ys = yearScore(y); years.push({ y, gz, score: ys.score, level: ys.level }); }
      const rel = B.relations(chart, d.gz).filter((r) => r.kind === 'chong' && (r.pos === 'day' || r.pos === 'month'));
      const side = sideOf;
      const G = B.gejuFlowState(chart, d.gz);
      const gFill = (x) => x.replace('{geju}', chart.gejuA.name).replace('{s}', G.res.join('、'));
      const gText = G ? t.gejuSum[G.k].text + (G.k === 'xiang' && hv.frontLevel.dots <= 2 && hv.backLevel.dots <= 2 ? t.gejuSum.xiangLow : G.k === 'po' && hv.frontLevel.dots >= 4 && hv.backLevel.dots >= 4 ? t.gejuSum.poHigh : '') : '';
      const chongT = rel.length ? `${rel.some((r) => r.pos === 'day') ? '感情和自己的狀態' : '工作環境'}容易有變動。` : '';
      const summary = `${d.startYear}–${d.endYear} 年（虛歲 ${d.startAge}–${d.endAge}）：${t.dySum[`${side(hv.frontLevel)}-${side(hv.backLevel)}`]}${yg ? chongT.replace('感情和自己的狀態', '身體和情緒').replace('工作環境', '家裡和學校的環境') : chongT}${gText}`;
      const basis = [`${d.gz}大運：天干${d.stemGod}、地支${d.branchGod}`, rel.length ? `大運地支沖你的${rel.map((r) => ZPOS[r.pos]).join('和')}` : '', G ? gFill(t.gejuSum[G.k].basis) : ''].filter(Boolean).join('；');
      const okY = years.filter((x) => x.level.dots >= 4).sort((a, z) => z.score - a.score).slice(0, 2).map((x) => x.y).sort(), badY = years.filter((x) => x.level.dots <= 2).sort((a, z) => a.score - z.score).slice(0, 2).map((x) => x.y).sort();
      const ylab = (arr) => `${arr.join('、')} 年`;
      const dMore = okY.length && badY.length ? DD.sumDec.replace('{p}', ylab(okY)).replace('{n}', ylab(badY)) : okY.length ? DD.sumDecP.replace('{p}', ylab(okY)) : badY.length ? DD.sumDecN.replace('{n}', ylab(badY)) : '';
      const dTxt = Object.fromEntries(co.cats.map((c) => [c.key, (c.paras || []).join('')]));
      const ySaid = (yy, sg) => { const x = dyTally.find((q) => q.m.y === yy); return x && CATS.some((cc) => x.v[cc].v * sg > 0 && (dTxt[cc] || '').includes(`${yy} 年`)); };
      const bYA = years.filter((x) => x.level.dots >= 4).sort((a, z) => z.score - a.score), wYA = years.filter((x) => x.level.dots <= 2).sort((a, z) => a.score - z.score);
      const bY = bYA.find((x) => ySaid(x.y, 1)) || bYA[0], wY = wYA.find((x) => ySaid(x.y, -1)) || wYA[0];
      const yWhy = (yy, sg) => { const x = dyTally.find((q) => q.m.y === yy); if (!x) return ''; const c = CATS.map((cc) => ({ cc, v: x.v[cc].v * sg, hit: (dTxt[cc] || '').includes(`${yy} 年`) })).filter((q) => q.v > 0).sort((a, z) => (z.hit - a.hit) || (z.v - a.v))[0]; if (!c || c.v <= 0) return sg > 0 ? '整體比較順' : '整體比較吃力'; const w = x.v[c.cc].why.find(([n]) => Math.sign(n) === sg)?.[1] || ''; const card = BZ[evKey(c.cc, w, sg)]; return card ? card.th : `${AREA_BOX(c.cc)}比較${sg > 0 ? '順' : '吃力'}`; };
      const hv0 = B.dayunHalves(chart, d.gz), dLv = hv0.frontLevel.dots >= 4 && hv0.backLevel.dots >= 4 ? { dots: 4, name: '偏順' } : hv0.frontLevel.dots <= 2 && hv0.backLevel.dots <= 2 ? { dots: 2, name: '比較費力' } : null;
      const dBox = boxGen(dFacts, dLv, '這十年', co.cats.flatMap((c) => c.paras || []).join(''), AREA_BOX, bY ? `${bY.y} 年${yWhy(bY.y, 1) ? `，${yWhy(bY.y, 1)}` : ''}` : '', wY ? `${wY.y} 年${yWhy(wY.y, -1) ? `，${yWhy(wY.y, -1)}` : ''}` : '');
      return { title: `${d.gz}大運`, sub: `${d.startYear}–${d.endYear}・虛歲 ${d.startAge}–${d.endAge}`, summary: dBox.s1, summaryMore: dBox.more, summaryFold: [...paras.slice(1), summary, ...(dMore ? [dMore.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2')] : [])], basis, paras: paras.slice(0, 1), cats: co.cats, years };
    },
    year(y) {
      const ms = months(y).map(wrap);
      const yearGz = ms[0].raw.yearGz;
      const ys = chart ? yearScore(y) : null;
      const pr = ys ? paras(ys, '流年', { y }) : null;
      let box = ys ? summary(ys, '流年', { y, ms }) : { summary: null };
      let bMore = ys ? yearMore(y, ms) : [], bFold = [];
      if (pr) {
        const tl = monthTally(y), seen = pr.cats.flatMap((c) => c.paras || []).join('');
        const catTxt = Object.fromEntries(pr.cats.map((c) => [c.key, (c.paras || []).join('')]));
        const why = (p, sg) => { const x = tl.find((q) => +q.m.start === +p.start); if (!x) return ''; const lab = mLab(p.start, y); const cs = CATS.map((cc) => ({ cc, v: x.v[cc].v * sg, hit: (catTxt[cc] || '').includes(lab) })).filter((c) => c.v > 0).sort((a, z) => (z.hit - a.hit) || (z.v - a.v)); const c = cs[0]; if (!c) return sg > 0 ? '整體比較順' : '整體比較吃力'; const w = x.v[c.cc].why.find(([n]) => Math.sign(n) === sg)?.[1] || ''; const card = BZ[evKey(c.cc, w, sg)]; return card ? card.th : `${AREA_BOX(c.cc)}比較${sg > 0 ? '順' : '吃力'}`; };
        const said = (p, sg) => { const x = tl.find((q) => +q.m.start === +p.start); const lab = mLab(p.start, y); return x && CATS.some((cc) => x.v[cc].v * sg > 0 && (catTxt[cc] || '').includes(lab)); };
        const bpA = ms.filter((p) => p.level?.dots >= 4).sort((a, z) => z.score - a.score), wpA = ms.filter((p) => p.level?.dots <= 2).sort((a, z) => a.score - z.score);
        const bp = bpA.find((p) => said(p, 1)) || bpA[0], wp = wpA.find((p) => said(p, -1)) || wpA[0];
        const lab = (p, sg) => p ? `${mLab(p.start, y)}${why(p, sg) ? `，${why(p, sg)}` : ''}` : '';
        const g = boxGen(pr.facts, ys.level, y === new Date().getFullYear() ? '今年' : `${y} 年`, seen, AREA_BOX, lab(bp, 1), lab(wp, -1));
        bFold = [box.summary, ...bMore];
        box = { summary: g.s1, basis: box.basis };
        bMore = g.more;
      }
      return {
        title: `${y} ${yearGz}年`, sub: `${md(ms[0].start)} 立春起，到隔年 ${md(ms[11].end)} 前`,
        level: ys?.level, score: ys?.score,
        ...box,
        summaryMore: bMore, summaryFold: bFold,
        ...(ys ? asRead(pr, [...(chart.dayun ? [] : [t.noDayun]), ...(switches.has(y) ? [switchLine(switches.get(y), switches.get(y).late ? '這個流年結束前，' : '今年 ')] : []), ...monthSpread(ms), taisuiLine(yearGz, ms)]) : { paras: [`流年 ${yearGz}。設定生日後會顯示參考等級。`] }),
        items: ys ? items(ys) : [], periods: ms, barLabel: (p) => String(p.start.getMonth() + 1),
      };
    },
    tag(date) {
      const p = periodAt(date);
      return p ? { text: `${p.raw.yearGz}年・${p.title}${p.level ? `・${p.level.name}` : ''}`, period: p } : null;
    },
    rules: [
      '干支：lunar-javascript 排盤，以節氣換月、立春換年。選了出生地，就會依當地當年的時差和日光節約時間換成標準時間（資料來自 IANA 時區資料庫）；自己填經緯度的地點照你填的時區算。',
      '真太陽時（選項，預設不用）：照出生地看到太陽的位置定的時間，用經度和均時差（太陽在一年裡忽快忽慢的差距）換算。在出生資料打開後，八字的日柱、時柱照真太陽時排；年柱、月柱看節氣，不受影響。各派對要不要用看法不同，沒打開時照標準時間排。',
      '身強身弱：數天干和地支藏干裡生扶日主的比例，月支加倍；48% 以上身強、38% 以下身弱，中間算中和。五行裡生扶日主的佔兩種，平均是四成左右，界線參考古書命例訂的。',
      '接近界線時減輕影響（我們自己加的）：比例離 38% 或 48% 不到 3 個百分點時，差一點喜忌就會不同。所以界線兩邊看法不一樣的十神只算一部分，剛好在界線上算 2.5 成，離得越遠算越多，超過 3 個百分點算全部。',
      '一面倒的命盤：日主幾乎沒有根，或強到財、官殺都沒有根，但不合從格條件時，古書有兩派。這裡照扶抑（《子平真詮》一派）看；《滴天髓》任鐵樵的註主張順著最旺的五行走，喜忌會相反。',
      '喜忌的判斷順序：先看化格，再看從格，都不是才用身強身弱（扶抑），最後看調候。',
      '化格（依《子平真詮》《滴天髓》的條件）：日干和月干或時干五合、只合一個；化出的五行是月令本氣；其他天干沒有剋它的；日干在地支的本氣、中氣都沒有同五行的根（只剩餘氣不算有根）。喜化出的五行和生它的五行，忌剋它的五行。十神照日主列，方便對照。',
      '從格（依《滴天髓》從象）：日干在地支的本氣、中氣都沒有根，地支裡的印也很少，月令就是最旺的一組（食傷叫從兒、財叫從財、官殺叫從殺），這一組佔食傷、財、官殺的一半以上，而且沒有另一股力量跟它相剋，就跟著它走；天干有比劫、印但沒有根時，不影響從格。幫身的字 75% 以上（天干透食傷時要 80% 以上）、月令是比劫或印、天干沒有財和官殺，叫從強，喜印比劫、忌財官殺。條件不完全符合就照身強身弱看。',
      '扶抑：身強喜食傷、財、官殺，忌比劫、印；身弱反過來。中和的命盤日主不強不弱，改看格局：格局的相神是喜用，會破壞格局的十神是忌神。',
      '調候（依《窮通寶鑑》）：生在子、丑月（大雪到立春前）要火，生在午、未月（芒種到立秋前）要水；命盤裡這個五行不到 1 份時調候優先，它所屬的十神算喜用。生在亥月（立冬到大雪前）剛入冬、巳月（立夏到芒種前）剛入夏，還不算太冷太熱，所以只在金和水（或木和火）佔命盤六成以上時才看，而且只調一級：原本是忌神的改成不算喜忌，原本不算喜忌的才算喜用。六成和只調一級是我們自己定的。',
      '流月、流年天干的十神：喜 +2、忌 −2。地支看全部藏干，依份量加總（一個藏干算 1，兩個是 0.7、0.3，三個是 0.6、0.3、0.1），喜用加、忌神扣，最多 ±1。傳統上流年以天干為重，所以天干份量比較大。',
      '地支相沖、六合要看被沖、被合的那個地支對你是好是壞。沖到喜用扣最多（日支 −2，其他柱 −1），沖到不算喜忌的只扣一點，沖到忌神反而加一點（日支 +1，其他柱 +0.5），因為把不利的東西鬆開了。合住忌神加分（日支 +1，其他柱 +0.5），合到不算喜忌的加一半，合住喜用不加不減，因為助力也被絆住。命盤裡同一個地支出現兩次只算一次，取份量重的那一柱。流年用同一套規則。',
      '個人平均校正（我們自己加的，傳統八字沒有這一步）：先算你的命盤遇到全部 60 組干支的平均分數，每年、每月的分數都減掉這個平均。喜用和忌神的組數常常不一樣多（例如身弱喜兩組、忌三組），用個人平均當基準，等級說的就是「比你自己的平常好或差」。±1 以內算持平，±2.5 以上算有利或費力。',
      '流月加流年底色（傳統看法）：流月是在流年的底色上起伏，所以流月分數再加上當年流年分數的一半。',
      '流年加大運底色（傳統看法）：流年是在大運的底色上起伏，所以流年分數再加上那五年大運分數的一半。起運前還沒有大運，沒填性別排不出大運，這兩種情況流年只看流年干支本身。',
      '地支相刑、相害（寅巳申、丑戌未、子卯、辰午酉亥自刑；子未、丑午、寅巳、卯辰、申亥、酉戌相害）：刑害日支 −1，刑害其他柱各 −0.5；同時相沖的刑只算沖。',
      '三合、半合（申子辰水、亥卯未木、寅午戌火、巳酉丑金；半合要有子午卯酉）：合出的五行是喜用 +1（半合 +0.5），是忌神 −1（半合 −0.5）。',
      '神煞（依《三命通會》口訣）：天乙貴人、文昌看日干；桃花、驛馬、華蓋看年支和日支。神煞只寫進解讀，不加減分數。',
      '天干五合、伏吟、沖太歲只寫進解讀，不加減分數。流年「上半年偏重天干、下半年偏重地支」是常見的簡化說法。',
      '大運：lunar-javascript 依性別順排或逆排，起運年齡用節氣距離換算。沒填性別就不排大運。換大運的那一年，等級整年都用新的大運算，頁面會寫出幾月換；如果換的日子在立春前，還算前一個流年，新的大運從下一年開始算。日期是推算的，各家算法可能差幾天到半個月。',
      '大運的分數（一生總圖和流年底色用）：古書主張一步大運的天干和地支要十年一起看，所以前五年、後五年都同時算天干和地支，只是比重不同：前五年天干 6 成、地支 4 成，後五年天干 3 成、地支 7 成。天干是喜用 +2、忌神 −2；地支看全部藏干，最多 ±2，再加上地支跟你命盤的沖、合、刑、害和三合、半合，分數跟流年同一套。混合後起伏會變小，所以再乘 1.5。兩段各自減掉你的命盤遇到全部 60 組干支的平均，中線就是你自己的平常。',
      '六類（感情、工作、財務、人際、健康、自我，跟日記的標籤同一組）：天干、地支的十神各歸一類（官殺→工作、財→財務、比劫→人際、印和食傷→自我），沖合刑害依柱位歸類（年柱→人際，月柱、時柱→工作，日柱→感情），神煞依意思歸類。感情看日支（夫妻宮）的沖合刑害伏吟、配偶星（女命看官殺、男命看財，沒填性別不看）、剋配偶星的字（女命看食傷、男命看比劫）、桃花和天干合日主。健康只寫作息、壓力和體力，看喜忌和身強弱，不寫疾病。流月只列有變化的類別，感情每個月都寫。',
      '每一步大運的解讀：前五年偏重天干、後五年偏重地支，各自的十神對你是喜用、忌神或不算喜忌；再看大運干支跟本命四柱的沖、合、刑、害、三合、伏吟，對格局的影響，和大運地支帶的神煞。年齡分成青少年（中間歲數 18 以下）、成年早期（38 以下）、中年（58 以下）、晚年，寫法不同。前後五年的等級跟一生總圖一樣，十年裡每一年的等級跟流年頁一樣。',
      '格局（依《子平真詮》）：看月令（月支）藏干。本氣是比肩叫建祿格；是劫財時，甲生卯月、丙生午月、庚生酉月、壬生子月叫月刃格，其他叫月劫格。其他情況用本氣取格，透出在年、月、時干時力量更明顯。辰、戌、丑、未月藏干雜，本氣沒透出而中氣或餘氣透出時，用透出的那個取格。',
      '成格、破格、救應（依《子平真詮》）：正官、財、正印、食神是順用的格，要有相神護著；七殺、傷官、月刃是逆用的格，要有東西制它。偏印在食神格裡叫梟神，會奪食，要制；但《子平真詮》論印格時正印、偏印一起看，所以偏印格這裡照印格順用。例如正官格怕傷官、怕官殺混雜，財格怕比劫奪財，印格怕財壞印，食神格怕偏印奪食，七殺格要食神制或印化，傷官格見官要有印護著。破格的條件出現時，如果命盤裡有能制住它的字（救應），算破而有救。建祿、月刃、月劫格本身不取用，看命盤透出的官、財、殺、食傷當用神。破格的那個字如果被別的天干五合絆住，也算有救。月令被沖不算破格，只提醒根基容易變動。看的範圍是天干和地支本氣，不含月支本身。',
      '格局跟分數：身強、身弱、化格、從格的喜忌不看格局；中和的命盤用格局定喜忌。格局成立時，相神就算是你的忌神也只扣一半，因為它同時在幫格局。',
    ],
  };
}

// ---------- 星座 ----------
async function makeAstro() {
  const [A, t, b, NT, SC] = await Promise.all([S.loadAstronomy(), texts('astro-texts'), birth(), texts('natal-astro'), texts('astro-scenes')]);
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
  const hitSentence = (h) => SC.fast?.[h.body]?.[h.point]?.[natureKey(h)] || t.transit[h.body]?.[h.point]?.[natureKey(h)] || t.planets[h.body][h.nature];
  const hitLabel = (h) => `${h.slow ? '' : md(h.date) + ' '}${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}`;
  const withBase = (s) => [...s.items.map((h) => ({ label: hitLabel(h), pts: h.pts })), { label: '個人平均校正', pts: -s.base }];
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
      return `${md(d.date)} ${d.back ? '逆行退回' : again ? '再次進入' : '進入'}${what}`;
    });
    const route = moves.length ? `${name}年初在${at(sp.start)}，${moves.join('，')}。` : `${name}全年在${at(sp.start)}。`;
    const lines = moves.length ? [`年初在${at(sp.start)}。`, ...moves.map((x) => `${x}。`)] : [`全年在${at(sp.start)}。`];
    if (!sp.hasHouses) return { route: `${route}${t.slow[sp.body]}。`, lines, houses: [] };
    // 每一宮待的期間（逆行進出同一宮會有好幾段）
    const segs = [];
    let cur = { h: sp.start.house, from: null };
    for (const e of sp.events) if (e.kind === 'house') { segs.push({ ...cur, to: e.date }); cur = { h: e.value, from: e.date }; }
    segs.push({ ...cur, to: null });
    const order = [];
    for (const g of segs) if (!order.includes(g.h)) order.push(g.h);
    const span = (g) => (!g.from && !g.to ? '全年' : !g.from ? `到 ${md(g.to)}` : !g.to ? `${md(g.from)} 起` : `${md(g.from)}–${md(g.to)}`);
    const houses = order.map((h) => {
      const sg = segs.filter((g) => g.h === h);
      const when = sg.length === 1 && !sg[0].from && !sg[0].to ? `${name}全年在第 ${h} 宮` : `${name}在第 ${h} 宮，${sg.map(span).join('、')}`;
      return { h, text: `${when}：${t.transitHouse[sp.body][h]}`, m1: sg[0].from ? sg[0].from.getMonth() + 1 : 1, m2: sg[sg.length - 1].to ? sg[sg.length - 1].to.getMonth() + 1 : 12 };
    });
    return { route, lines, houses };
  };
  /** 開頭的總結：把相位依碰到的本命點分成順和有壓力兩邊，各挑最重的兩個生活面向 */
  const areaSplit = (hits) => {
    const w = {};
    for (const h of hits) { if (!h.pts) continue; const k = h.point; w[k] = w[k] || { pos: 0, neg: 0, bodies: { pos: new Set(), neg: new Set() } }; const side = h.pts > 0 ? 'pos' : 'neg'; w[k][side] += Math.abs(h.pts); w[k].bodies[side].add(S.ZH[h.body]); }
    const pick = (side) => Object.entries(w).filter(([, v]) => v[side] > v[side === 'pos' ? 'neg' : 'pos']).sort((a, b) => b[1][side] - a[1][side]).slice(0, 2);
    const fmt = (arr) => arr.map(([k]) => `「${t.points[k]}」`).join('和');
    const why = (arr, side) => arr.map(([k, v]) => `${t.points[k]}：${[...v.bodies[side]].slice(0, 2).join('、')}`);
    const P = pick('pos'), N = pick('neg');
    return { text: (P.length ? `比較順的是${fmt(P)}` : '') + (P.length && N.length ? '；' : '') + (N.length ? `壓力在${fmt(N)}` : '') + (P.length || N.length ? '。' : ''), basis: [...why(P, 'pos'), ...why(N, 'neg')] };
  };
  /** 等級的方向跟頁面列出來的相位多半相反時，說明是哪些相位帶過來的 */
  const whyLevel = (s, shown, unit = '月份') => {
    const dir = s.level.dots >= 4 ? 1 : s.level.dots <= 2 ? -1 : 0;
    if (!dir) return { text: '', basis: [] };
    const same = shown.filter((h) => h.pts * dir > 0).length, opp = shown.filter((h) => h.pts * dir < 0).length;
    if (opp <= same) return { text: '', basis: [] };
    const rest = s.items.filter((h) => !shown.includes(h) && h.pts * dir > 0).sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts)).slice(0, 2);
    if (rest.length) return { text: dir > 0 ? '寫到的影響裡壓力比較多，但還有別的助力，整體還是比你平常順。' : '寫到的影響裡順的比較多，但還有別的壓力，整體還是比你平常費力。', basis: [`${dir > 0 ? '另外的助力' : '另外的壓力'}：${rest.map((h) => `${S.ZH[h.body]}${h.aspect}本命${S.ZH[h.point]}`).join('、')}`] };
    return { text: dir > 0 ? `壓力的事比較多，但還是比你平常的${unit}少，所以算偏順。` : `順的事比較多，但還是比你平常的${unit}少，所以算偏費力。`, basis: [] };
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
  // ---- 六類 ----
  const AC = t.cat;
  const hasH = () => !!natal?.cusps;
  // 依據的時間分段：十年寫到年、流年寫到月、流月寫上中下旬
  const y0D = new Date().getFullYear();
  const yLabel = (a, b) => (a === y0D && b === y0D + 9 ? { when: AC.whole.decade, g: 0, r: [a, b] } : { when: a === b ? `${a} 年` : `${a}–${b} 年`, g: a * 100 + (b - a), r: [a, b] });
  const mLabel = (a, b) => (a === 1 && b === 12 ? { when: AC.whole.year, g: 0, r: [1, 12] } : { when: a === b ? `${a} 月` : `${a}–${b} 月`, g: a * 100 + b, r: [a, b] });
  const XUN = ['上旬', '中旬', '下旬'];
  const xLabel = (a, b) => (a === 1 && b === 3 ? { when: AC.whole.month, g: 0, r: [1, 3] } : { when: a === b ? XUN[a - 1] : `${XUN[a - 1]}到${XUN[b - 1]}`, g: a * 10 + b, r: [a, b] });
  const xun = (d) => { const i = d.getDate() <= 10 ? 1 : d.getDate() <= 20 ? 2 : 3; return xLabel(i, i); };
  const WHOLE_M = xLabel(1, 3);
  const LAB = { decade: yLabel, year: mLabel, month: xLabel };
  const houseTag = (h) => `第 ${h} 宮（${AC.short[h]}）`;
  const houseTone = (b) => (b === 'Jupiter' ? 1 : b === 'Saturn' ? -1 : 0);
  const houseW = (b) => (b === 'Jupiter' || b === 'Saturn' ? 1 : 0.5);
  const hitWhy = (h) => `${h.slow ? '' : md(h.date) + ' '}${S.ZH[h.body]}${h.pts > 0 ? `跟你的${S.ZH[h.point]}形成順的角度` : h.pts < 0 ? `跟你的${S.ZH[h.point]}形成有壓力的角度` : `跟你的${S.ZH[h.point]}合在一起`}`;
  const hitItem = (h, when, text) => ({ ...when, d: +(h.date || 0), ...toneGist(hitSentence(h), Math.sign(h.pts || 0)), w: Math.abs(h.pts || 0) + 0.01, text, why: hitWhy(h), body: h.body, pt: h.point, asp: h.aspect, slow: !!h.slow, date0: h.date, first: hitSentence(h).split('。')[0], face: Math.sign(h.pts || 0) || (['四分', '對沖'].includes(h.aspect) ? -1 : ['三分', '六合'].includes(h.aspect) ? 1 : 0) });
  // 先看碰到的本命點；碰到太陽、月亮、上升這種代表自己的點時，快行星的火星、水星依行星本身歸類
  const catOfHit = (h) => (h.body === 'Venus' || h.point === 'Venus' ? '感情' : ['Sun', 'Moon', 'ASC'].includes(h.point) && !h.slow && h.body === 'Mars' ? '健康' : ['Sun', 'Moon', 'ASC'].includes(h.point) && !h.slow && h.body === 'Mercury' ? '人際' : AC.point[h.point]);
  const ANG = { 合: 0, 六合: 60, 四分: 90, 三分: 120, 對沖: 180 };
  // 慢行星今年跟本命點精準的日期
  const yearDates = (h, y) => {
    const pt = natal.points.find((x) => x.key === h.point);
    const ds = pt ? S.exactDates(A, h.body, pt.lon, ANG[h.aspect], new Date(y, 0, 1), new Date(y + 1, 0, 1)) : [];
    if (ds.length) return { text: `最強在 ${ds.map((d) => `${md(d.date)}${d.retro ? '（逆行）' : ''}`).join('、')}。`, ex: ds.map((d) => md(d.date)).join('、'), retro: ds.some((d) => d.retro), ...mLabel(ds[0].date.getMonth() + 1, ds[ds.length - 1].date.getMonth() + 1) };
    // 還沒到最準：寫進到容許度內的那幾個月
    const sp = h.spans || [];
    const m1 = sp.length && sp[0].from ? sp[0].from.getMonth() + 1 : 1, m2 = sp.length && sp[sp.length - 1].to ? sp[sp.length - 1].to.getMonth() + 1 : 12;
    return { text: AC.near, retro: false, ...mLabel(m1, m2) };
  };
  const tailOfHit = (h) => (h.slow ? AC.tail[h.body === 'Jupiter' ? (h.pts < 0 ? 'hard' : 'soft') : h.body] || AC.tail.soft : AC.tail[h.nature === 'hard' ? 'hard' : 'soft']);
  const loveFlat = (key) => ({ s: pickOf(AC.loveFlatS, key), p: pickOf(AC.loveFlatP, key) });
  const venusRetro = (from, to) => {
    // 這段時間裡金星逆行的期間（起點可能在更早）
    const st = S.skyAt(A, from).retro.includes('Venus');
    const evs = [];
    for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) evs.push(...events(d.getFullYear(), d.getMonth()).filter((e) => e.body === 'Venus'));
    const r = evs.find((e) => e.kind === 'retro'), dEnd = evs.find((e) => e.kind !== 'retro' && (!r || e.date > r.date));
    if (!st && !r) return null;
    return { from: st ? null : r.date, to: dEnd ? dEnd.date : null };
  };
  const catOut = (bag, when, all, key, kind) => {
    const lf = loveFlat(key);
    if (!bag.has('感情')) bag.love(lf.s, lf.p, 90);
    const by = hasH() ? AC.by : AC.byNoHouse, fl = hasH() ? AC.flat : AC.flatNoHouse;
    return astroOut(bag, AC, by, (c) => fl[c].replace('{when}', when), { all, monthFlat: AC.monthFlat, scope: when, kind, key, lab: LAB[kind] });
  };
  const retroLine = (r) => `金星${r.from ? ` ${md(r.from)} 起` : '這段時間'}逆行${r.to ? `，${md(r.to)} 恢復順行` : ''}：感情和花費容易反覆，適合重新想想自己真正喜歡什麼。`;

  // ---- 加長：每類在結論後面加「主軸、時間怎麼走、節奏、具體做法」，重點框加主軸、時間和最該把握的月份 ----
  const DP = t.deep;
  const RULER = ['Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury', 'Venus', 'Pluto', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
  const TRAD = ['Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Saturn', 'Jupiter'];
  const VDIG = { 1: '入廟', 6: '入廟', 11: '入旺', 7: '落陷', 0: '落陷', 5: '失勢' };
  const body0 = (k) => natal?.bodies.find((x) => x.key === k);
  /** 本命背景一句：這一類的宮頭星座和宮主星落在哪一宮（感情看金星） */
  const bgLine = (c, its = [], scope = '今年') => {
    // 這段時間碰到宮主星（感情看金星）的行星：只寫行星和月份，意思在「時間怎麼走」
    const hits = its.filter((x) => x.body && (c === '感情' ? x.pt === 'Venus' : x.rulerOf));
    const bodies = [...new Set(hits.map((x) => x.body))].map((bd) => `${S.ZH[bd]}（${[...new Set(hits.filter((x) => x.body === bd).map((x) => x.when))].join('、')}）`);
    const touch = (r) => (bodies.length ? DP.touch.replace('{w}', scope).replace('{list}', bodies.join('、')).replace('{r}', r) : '');
    if (c === '感情') {
      const v = body0('Venus'), sg = S.signOf(v.lon), dig = VDIG[sg] ? DP.dig[VDIG[sg]] : '';
      return (hasH() && v.house ? DP.bgVenus : DP.bgVenusNoH).replace('{sign}', S.SIGNS[sg]).replace('{h}', v.house).replace('{s}', AC.short[v.house]).replace('{dig}', dig).replace('{touch}', touch('它'));
    }
    if (!hasH()) return '';
    const h = DP.home[c], sg = S.signOf(natal.cusps[h - 1]), r = RULER[sg], rb = body0(r);
    if (!rb?.house) return '';
    return (rb.house === h ? DP.bgSelf : DP.bg).replace('{a}', AC.area[c]).replace('{h}', h).replace('{r}', S.ZH[r]).replace('{rh}', rb.house).replace('{rs}', DP.rshort[rb.house]).replace('{touch}', touch(S.ZH[r]));
  };
  /** 小限：每年依年齡輪到一宮（從上升星座算整宮），那一宮星座的傳統守護星是年主星 */
  const prof = (y) => {
    if (!natal?.asc || !b?.date) return null;
    const [by, bm, bd] = b.date.split('-').map(Number), age = y - by;
    if (age < 1) return null;
    const hB = (age % 12) + 1;
    return { bd: `${bm}/${bd}`, a: ((age - 1) % 12) + 1, b: hB, lord: TRAD[(S.signOf(natal.asc) + hB - 1) % 12] };
  };
  /** 一段時間的日月食和水星逆行，各落在你的第幾宮 */
  const skyIn = (from, to) => {
    const evs = [];
    for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) evs.push(...events(d.getFullYear(), d.getMonth()));
    if (!hasH()) return { ecl: [], mr: [] };
    const ecl = evs.filter((e) => e.kind === 'eclipse').map((e) => { const h = natal.house(S.lonOf(A, 'Moon', e.date)); return { date: e.date, solar: e.label.startsWith('日食'), h, c: AC.house[h] }; });
    const mr = [];
    let cur = S.skyAt(A, from).retro.includes('Mercury') ? { from: null } : null;
    for (const e of evs.filter((x) => x.body === 'Mercury')) { if (e.kind === 'retro') cur = { from: e.date }; else if (cur) { mr.push({ ...cur, to: e.date }); cur = null; } }
    if (cur) mr.push({ ...cur, to: null });
    for (const r of mr) { r.h = natal.house(S.lonOf(A, 'Mercury', r.from || from)); r.c = AC.house[r.h]; }
    return { ecl, mr };
  };
  /** 日月食、水星逆行放進六類：依據寫一行，「時間怎麼走」寫它的意思 */
  const addSky = (bag, sky, lab, a0 = '年初', z0 = '年底') => {
    for (const r of sky.mr) {
      const a = r.from ? md(r.from) : a0, z = r.to ? md(r.to) : z0;
      bag.add(r.c, { ...lab(r.from || null, r.to || null), d: +(r.from || 0), tone: 0, w: 0.15, sky: 'retro', text: `${a}–${z} 水星逆行（第 ${r.h} 宮）`, gist: DP.retroWhat[r.c].split('，')[0], flowR: { a, z, h: r.h, c: r.c } });
    }
    for (const e of sky.ecl) {
      const k = DP.eclipseKind[e.solar ? 'solar' : 'lunar'];
      bag.add(e.c, { ...lab(e.date, e.date), d: +e.date, tone: 0, w: 0.15, sky: 'eclipse', text: `${md(e.date)} ${k}（第 ${e.h} 宮）`, gist: gistOf(t.lunation[e.solar ? 'new' : 'full'][e.h]), flowE: { d: md(e.date), k, h: e.h, x: t.lunation[e.solar ? 'new' : 'full'][e.h] } });
    }
  };
  const venusFlow = (r, a0 = '年初', z0 = '年底') => `${r.from ? md(r.from) : a0}–${r.to ? md(r.to) : z0} 金星逆行（從地球看金星往回走），喜歡什麼、想花錢在哪裡容易反覆；大筆消費和重要的感情決定，等順行後再定。`;
  const LABEL_RE = /^(今年的主軸|這十年的主軸|這一年的主軸|這十年的走向|時間怎麼走|每個月的節奏|每一年的節奏|具體做法|最該把握|最該留意)/;
  const listM = (ms, unit) => (ms.length ? `${ms.sort((a, z) => a - z).join('、')} ${unit}` : '');
  /** 一類的「時間怎麼走」：照時間排，整段期間的放到主軸 */
  const flowOf = (its, whole, told, max = 6, ex = true, tops = []) => {
    const sorted = [...its].sort((a, z) => (a.d || 0) - (z.d || 0) || a.g - z.g);
    const pickN = new Set([...its].filter((x) => (x.when !== whole || x.aux) && !x.cyc).sort((a, z) => z.w - a.w).slice(0, max));
    const out = [];
    for (const x of sorted) {
      if (!pickN.has(x) || x.cyc) continue;
      if (x.flowText) { out.push(x.flowText); continue; }
      if (x.flowR) { const pl = told.has('retro') ? '' : DP.retroPlain; told.add('retro'); out.push(DP.retro.replace('{a}', x.flowR.a).replace('{b}', x.flowR.z).replace('{tag}', houseTag(x.flowR.h)).replace('{plain}', pl).replace('{x}', DP.retroWhat[x.flowR.c])); continue; }
      if (x.flowE) { const pl = told.has('ecl') ? '' : DP.eclipsePlain; told.add('ecl'); out.push(pl + DP.eclipse.replace('{d}', x.flowE.d).replace('{k}', x.flowE.k).replace('{tag}', houseTag(x.flowE.h)).replace('{x}', x.flowE.x.replace(/。$/, '')) + '。'); continue; }
      if (x.house) { out.push(`${x.when}${x.house.b}走你的${houseTag(x.house.h)}：${x.house.th.split('。')[0]}。`); continue; }
      if (x.why && tops.includes(x)) { out.push((x.ex && ex ? DP.flowSeen : DP.flowSeenNoEx).replace('{w}', x.when).replace('{why}', x.why).replace('{ex}', x.ex)); continue; }
      if (x.rulerOf) { out.push(DP.rulerHit.replace('{w}', x.when).replace('{why}', x.why).replace('{r}', S.ZH[x.rulerOf.r]).replace('{h}', x.rulerOf.h).replace('{s}', AC.short[x.rulerOf.h]).replace('{x}', DP.rulerX[x.rulerOf.c][(x.tone || x.face) < 0 ? 'neg' : 'pos'])); continue; }
      if (x.why) {
        // 結論已經寫過的半句不再寫一次
        const said = new Set(tops.map((y) => y.gist));
        const rest = x.first.split('，').filter((q) => !said.has(q) && !said.has(q.replace(/^但/, ''))).join('，').replace(/^但/, '');
        out.push(rest ? `${x.when}${x.why}${x.ex && ex ? `，最強在 ${x.ex} 前後` : ''}：${rest}。` : (x.ex && ex ? DP.flowSeen : DP.flowSeenNoEx).replace('{w}', x.when).replace('{why}', x.why).replace('{ex}', x.ex));
        continue;
      }
      out.push(x.text.endsWith('。') ? x.text : `${x.text}。`);
    }
    return out.join('');
  };
  /** 節奏：每一段（月或年）這一類的分數加總，挑最順、最費力的幾段；跟結論相反的那幾段不列 */
  const rhythmOf = (vals, pr, nr, unit, T, area, base = 1, why = null, its = [], whole = '') => {
    const inR = (i, rs) => rs.some((r) => r[0] <= i && i <= r[1]);
    const idx = vals.map((v, i) => ({ v, i: i + base }));
    // 同一個月（年）這一類同時有順的和有壓力的行運：另外寫一句，不放進順或費力的清單
    const on = (x, i) => x.when !== whole && x.r && x.r[0] <= i && i <= x.r[1];
    const nm = (x, T2) => T2.replace('{b}', S.ZH[x.body] || x.body).replace('{pt}', S.ZH[x.pt] || x.pt);
    const mixOf = (i) => {
      const fc = (x) => x.tone || x.face || 0, p = its.find((x) => on(x, i) && fc(x) > 0), n = its.find((x) => on(x, i) && fc(x) < 0);
      if (!p && !n) return null;
      const lb = (x, T2) => (x.body ? nm(x, T2) : (x.why || x.gist || '').replace(/^[^：]*：/, ''));
      const wp = p ? lb(p, DP.mixPos) : why?.[i - base]?.p, wn = n ? lb(n, DP.mixNeg) : why?.[i - base]?.n;
      return wp && wn && wp !== wn ? { p: wp, n: wn } : null;
    };
    const P0 = idx.filter((x) => x.v >= 1 && !inR(x.i, nr)).sort((a, z) => z.v - a.v).slice(0, 3).map((x) => x.i);
    const N0 = idx.filter((x) => x.v <= -1 && !inR(x.i, pr)).sort((a, z) => a.v - z.v).slice(0, 3).map((x) => x.i);
    // 只有會跟「時間怎麼走」講反的月份才另外寫：列成順、但那個月有壓力的行運；列成費力、但那個月有順的行運；或兩種行運同月
    const hasT = (i, sg) => its.some((x) => on(x, i) && Math.sign(x.tone || x.face || 0) === sg);
    const MX = idx.map((x) => x.i).filter((i) => ((P0.includes(i) && hasT(i, -1)) || (N0.includes(i) && hasT(i, 1)) || (hasT(i, 1) && hasT(i, -1)) || (inR(i, pr) && inR(i, nr))) && mixOf(i));
    const P = P0.filter((i) => !MX.includes(i)), N = N0.filter((i) => !MX.includes(i));
    // 列出來的月份（年份）如果這一類別的地方沒寫到同方向的原因，補一句是哪顆行星
    const covered = (i, sg) => its.some((x) => x.when !== whole && x.r && x.r[0] <= i && i <= x.r[1] && Math.sign(x.tone) === sg);
    const lab0 = (ms) => (unit === '年' ? `${ms.sort((a, z) => a - z).join('、')} 年` : listM(ms, unit));
    const labS = (ms, sg) => {
      if (!why) return lab0(ms);
      const need = new Set(ms.filter((i) => !covered(i, sg) && why[i - base]?.[sg > 0 ? 'p' : 'n']));
      if (!need.size) return lab0(ms);
      return ms.sort((a, z) => a - z).map((i) => (need.has(i) ? `${i} ${unit}（${why[i - base][sg > 0 ? 'p' : 'n']}）` : `${i} ${unit}`)).join('、');
    };
    const r = P.length && N.length ? T[0] : P.length ? T[1] : N.length ? T[2] : MX.length ? '' : T[3];
    // 有順有卡的月份：同一組行星的放一句
    const grp = new Map();
    for (const i of MX) { const m = mixOf(i), k = `${m.p}|${m.n}`; if (!grp.has(k)) grp.set(k, { m, is: [] }); grp.get(k).is.push(i); }
    const mixS = [...grp.values()].map(({ m, is }, k) => DP.rhythmMix.replace('{a}在 ', k ? '' : `${area}在 `).replace('{ms}', lab0(is)).replace('{pos}', m.p).replace('{neg}', m.n)).join('');
    return (r ? r.replace('{p}', labS(P, 1)).replace('{n}', labS(N, -1)).replace('{a}', area) : '') + mixS;
  };
  // ---- 白話段落：課題、平常的樣子、訊號、做法，轉折的時間寫在句子裡；術語和時間表收進依據 ----
  const PT7 = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'ASC', 'MC'];
  const clsOf = (x) => (x.asp === '三分' || x.asp === '六合' ? 'soft' : x.asp === '四分' || x.asp === '對沖' ? 'hard' : x.asp === '合' ? (x.body === 'Jupiter' ? 'soft' : 'hard') : null);
  const cardOf = (x) => {
    if (x.rulerOf) return null;
    if (x.house?.hb) { const k = SC.house[`${x.house.hb}|${x.house.h}`]; return k ? { ...k, kind: 'house', tone: houseTone(x.house.hb) } : null; }
    if (x.body && x.slow && PT7.includes(x.pt)) { const cl = clsOf(x), k = cl && SC.asp[`${x.body}|${cl}|${x.pt}`]; return k ? { ...k, kind: 'asp', tone: cl === 'soft' ? 1 : -1 } : null; }
    return null;
  };
  const W0 = { year: '今年', decade: '這十年', month: '這個月' };
  const roughW = (x, kind) => {
    if (!x.r || x.when === AC.whole[kind]) return '';
    const [a, z] = x.r;
    if (kind === 'decade') return a === z ? `${a} 年` : `${a}–${z} 年`;
    if (kind === 'month') return x.when;
    if (a === 1 && z === 12) return '';
    const n = z - a + 1;
    if (n >= 4 && a <= 2 && z <= 7) return '前半年';
    if (n >= 4 && a >= 6 && z === 12) return '下半年';
    if (n >= 8) return a <= 2 ? '前大半年' : '這一年大部分時間';
    return a === z ? `${a} 月` : `${a}–${z} 月`;
  };
  const narrow = (x, kind) => x.r && x.when !== AC.whole[kind] && x.r[1] - x.r[0] <= (kind === 'decade' ? 1 : 1);
  const PR = {
    open: { year: ['今年{a}的重點是：{th}。', '今年在{a}上，{th}。', '{a}方面，今年{th}。', '說到{a}，今年最明顯的是{th}。'], decade: ['這十年{a}的重點是：{th}。', '這十年在{a}上，{th}。', '{a}方面，這十年{th}。', '說到{a}，這十年最明顯的是{th}。'] },
    at: ['這在{w}最明顯：', '{w}特別明顯：', '尤其是{w}，'],
    same: ['另外，{w}{th}：{lk}', '{w}還有一件事，{th}：{lk}', '同時，{w}{th}：{lk}'],
    up: ['好在{w}{th}：{lk}可以把力氣先放在這裡。', '{w}會輕鬆一些，{th}：{lk}', '{w}情況會鬆一點，{th}：{lk}卡住的事可以排到那段時間再推。'],
    down: ['不過{w}也要留意，{th}：{lk}', '但{w}{th}：{lk}那段時間先顧好已經有的成果，不急著推新的。', '只是{w}{th}：{lk}順的地方照常推，卡的地方給自己多一點時間。', '要注意的是{w}，{th}：{lk}'],
    sign: { neg: ['訊號是{s}。', '通常最先出現的是{s}。', '如果發現{s}，就是該停下來調整的時候。', '可以留意一個徵兆：{s}。'], pos: ['像是{s}，就是可以往前推的時候。', '當{s}，代表這股順勢已經在了。', '{s}，都是機會來了的樣子。', '看到{s}，就可以放手去做。'] },
    turn1: ['{w}{t}。', '{w}是比較特別的時候：{t}。', '時間點上，{w}要特別看一下：{t}。', '另外有幾個時間點。{w}，{t}。'],
    chongLine: '',
    turn2: ['到了{w}，{t}。', '{w}則是{t}。', '再來是{w}：{t}。'],
    vrP: '',
    quiet: { year: '今年{a}沒有長時間的大變化，比較值得注意的是幾個時間點。', decade: '這十年{a}沒有長時間的大變化，比較值得注意的是幾個年份。' },
  };
  const clause1 = (x) => (x || '').replace(/^[^：]*：/, '').split(/[，。；]/)[0];
  const turnOf = (x, c, card, w) => {
    if (card?.kind === 'asp') return card.tn;
    if (x.rulerOf) { const sg = (x.tone || x.face) < 0 ? 'neg' : 'pos'; return `${x.pt === 'Venus' && c !== '感情' ? SC.venusClause[sg] + '，' : ''}${SC.ruler[c][sg]}`; }
    if (x.vr) return `${SC.vr.lk}；${SC.vr.dd}`;
    if (x.flowR) return `${SC.mr[c].lk}，${SC.mr[c].dd}`;
    if (x.flowE) return SC.ecl[x.flowE.h];
    return null;
  };
  const bodyOfX = (x) => x.house?.hb || x.hb || x.body;
  const clsOfCard = (f) => (f.card.kind === 'asp' ? clsOf(f.x) : (f.card.tone || 0) > 0 ? 'soft' : 'hard');
  const tmOf = (c, f, alt = false) => (alt && SC.tmc2?.[c]?.[`${bodyOfX(f.x)}|${clsOfCard(f)}`]) || SC.tmc?.[c]?.[`${bodyOfX(f.x)}|${clsOfCard(f)}`] || f.card.th;
  const sgn = (f) => Math.sign(f.card?.tone || f.x.tone || f.x.face || 0);
  const PA = {
    open: { year: ['{Y}{a}的課題是{tm}。', '{Y}在{a}上，最重要的功課是{tm}。', '說到{a}，{Y}要做的是{tm}。', '{a}方面，{Y}的重點是{tm}。'],
      decade: ['這十年{a}的課題是{tm}。', '這十年在{a}上，最重要的功課是{tm}。', '說到{a}，這十年要做的是{tm}。', '{a}方面，這十年的重點是{tm}。'] },
    at: ['這在{w}最明顯：', '{w}最容易感覺到：', '最明顯的是{w}，'],
    whole: { pos: ['另一方面，{t}。', '也有好的部分：{t}。'], neg: ['同時也要留意，{t}。', '要小心的是，{t}。'], mid: ['另外，{t}。', '還有一件事：{t}。'] },
    openH: { year: ['{Y}{a}的重點是：{th}。', '{Y}在{a}上，{th}。', '{a}方面，{Y}{th}。'], decade: ['這十年{a}的重點是：{th}。', '這十年在{a}上，{th}。', '{a}方面，這十年{th}。'] },
    ev: {
      first: { up: ['{w}會比較好過：{t}。', '{w}是比較順的時候：{t}。'], down: ['{w}要多留意：{t}。', '{w}比較吃力：{t}。'], sameN: ['{w}也要多留意：{t}。', '另外，{w}{t}。'], sameP: ['{w}也比較順：{t}。', '另外，{w}{t}。'], mid: ['{w}{t}。', '另外，{w}{t}。'] },
      next: { up: ['到了{w}，情況會好一點：{t}。', '{w}則比較順：{t}。', '{w}會更好過一些：{t}。'], down: ['到了{w}，要多留意：{t}。', '{w}則要放慢：{t}。'], sameN: ['{w}也要小心：{t}。', '到了{w}，{t}。'], sameP: ['{w}也比較順：{t}。', '到了{w}，{t}。'], mid: ['到了{w}，{t}。', '{w}則是{t}。'] },
    },
    sign: { neg: ['最早的訊號通常是{s}。', '可以留意一個徵兆：{s}。', '如果發現{s}，就是該調整的時候。'], pos: ['像是{s}，就是可以往前推的時候。', '看到{s}，就可以放手去做。', '當{s}，代表時機到了。'] },
    upDo: ['比較順的那段時間，{d}', '順的時候，{d}'],
  };
  const proseA = (c, its, kind, page) => {
    const k = page.i++, v = (page.seed + k) % 2, pick = (arr, n = k) => arr[(page.seed + n) % arr.length];
    const pickU = (arr, n = k) => { for (let i = 0; i < arr.length; i++) { const x = arr[(page.seed + n + i) % arr.length]; if (!page.tpl.has(x)) { page.tpl.add(x); return x; } } return pick(arr, n); };
    const a = { 財務: '錢', 自我: '自己' }[c] || AC.area[c], Y = W0[kind];
    const facts = its.map((x) => ({ x, card: cardOf(x) })).sort((p, q) => q.x.w - p.x.w);
    const cards = facts.filter((f) => f.card);
    const out = [];
    const sp = (x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2').replace(/(\d)([\p{Script=Han}])/gu, (m, p1, p2) => (p2 === '年' || p2 === '月' || p2 === '日' ? m : `${p1} ${p2}`)).replace(/  +/g, ' ');
    // 主線：分量夠的難題優先（課題），否則取最重的
    const full = kind === 'decade' ? 10 : 12, ew = (f) => f.x.w * (0.6 + 0.4 * Math.min(f.x.r && f.x.when !== AC.whole[kind] ? f.x.r[1] - f.x.r[0] + 1 : full, full) / full);
    const byE = [...cards].sort((p, q) => ew(q) - ew(p)), top = byE[0], negTop = byE.find((f) => sgn(f) < 0);
    const theme = negTop && top && ew(negTop) >= 0.55 * ew(top) ? negTop : top;
    const used = new Set();
    let tTone = 0;
    if (theme) {
      used.add(theme.x); tTone = sgn(theme);
      const w = roughW(theme.x, kind);
      const alt = kind === 'year' && page.y0 % 2 === 1 && SC.tmc2?.[c]?.[`${bodyOfX(theme.x)}|${clsOfCard(theme)}`];
      out.push((theme.card.kind === 'house' && !alt ? pickU(PA.openH[kind]).replace('{th}', theme.card.th.replace(new RegExp(`^${a}上的?，?`), '')) : pickU(PA.open[kind]).replace('{tm}', tmOf(c, theme, kind === 'year' && page.y0 % 2 === 1))).replace('{Y}', Y).replace('{a}', a) + (w ? pickU(PA.at, k + 1).replace('{w}', w) : '') + theme.card.lk[v % theme.card.lk.length] + (theme.card.lk.length > 1 && !w ? theme.card.lk[1 - v] : ''));
    }
    // 其他時間點：依時間排，寫成同一個故事
    const bodyT = theme && bodyOfX(theme.x);
    const sup = cards.find((f) => !used.has(f.x) && f.card.th !== theme?.card.th && !(narrow(f.x, kind) && f.card.kind === 'asp') && !(bodyOfX(f.x) === bodyT && sgn(f) === tTone));
    const evs = [];
    if (sup) { used.add(sup.x); evs.push({ f: sup, w: roughW(sup.x, kind), t: sup.card.lk[0].includes(sup.card.th.slice(0, 4)) ? sup.card.lk[0].replace(/。$/, '') : `${sup.card.th}，${sup.card.lk[0].replace(/。$/, '')}`, r: sup.x.r || [0, 0], sg: sgn(sup) }); }
    for (const f of facts) {
      if (evs.length >= 3 || used.has(f.x) || !narrow(f.x, kind)) continue;
      const t1 = turnOf(f.x, c, f.card); if (!t1) continue;
      const w = roughW(f.x, kind), sg = f.x.flowR || f.x.vr ? -1 : sgn(f), t = t1.replace(/。$/, '').replace(/^這段時間/, '');
      if (evs.some((e) => e.t === t || (e.w === w && e.sg === sg))) continue;
      used.add(f.x); evs.push({ f, w, t, r: f.x.r || [0, 0], sg });
    }
    if (evs.length) {
      const wholeE = evs.filter((e) => !e.w), timed = evs.filter((e) => e.w).sort((p, q) => p.r[0] - q.r[0] || p.r[1] - q.r[1]);
      const rel = (e) => (!e.sg ? 'mid' : tTone && e.sg !== tTone ? (e.sg > 0 ? 'up' : 'down') : !tTone ? (e.sg > 0 ? 'up' : 'down') : e.sg > 0 ? 'sameP' : 'sameN');
      const S = [...wholeE.map((e) => pickU(PA.whole[e.sg > 0 ? 'pos' : e.sg < 0 ? 'neg' : 'mid'], k + 2).replace('{t}', e.t)),
        ...timed.map((e, j) => (timed.slice(0, j).some((q) => q.sg && e.sg && q.sg !== e.sg && q.r[0] <= e.r[1] && e.r[0] <= q.r[1]) ? (e.sg < 0 ? '同一段時間裡，{w}同時有要小心的事：{t}。' : '同一段時間裡，{w}也有比較順的事：{t}。') : pickU(PA.ev[j ? 'next' : 'first'][j && timed[j - 1].sg === e.sg && e.sg ? (e.sg > 0 ? 'sameP' : 'sameN') : rel(e)], k + 3 + j)).replace('{w}', e.w).replace('{t}', e.t))].map((x) => x.replace(/：這段時間/, '：'));
      if (!theme) out.push(PR.quiet[kind].replace('{a}', a));
      out.push(S.join(''));
    }
    if (theme) {
      const tw = roughW(theme.x, kind) || Y, swl = sup ? roughW(sup.x, kind) || Y : Y, here = (t, w) => t.replace(/這段時間/g, w);
      let p3 = pickU(PA.sign[tTone > 0 ? 'pos' : 'neg'], k + 5).replace('{s}', theme.card.sg).replace('發現你發現', '發現').replace('當你發現', '當') + here(theme.card.dd[v % theme.card.dd.length], tw);
      if (sup && sgn(sup) && sgn(sup) === -tTone) p3 += here(sup.card.dd[(page.seed + 1) % sup.card.dd.length], swl);
      out.push(p3);
    }
    return out.map(sp);
  };
  /** 重點框：整體的課題、最吃力和最順的地方，轉折的月份（年份）寫原因 */
  const boxFacts = (bag) => CATS.flatMap((c) => bag.m[c].items.map((x) => ({ c, x, card: cardOf(x) }))).filter((f) => f.card).sort((p, q) => q.x.w - p.x.w);
  const boxLead = (facts, lv, W, seen = '') => {
    const fresh = (arr) => arr.find((x) => !seen.includes(x.replace(/。$/, ''))) || '';
    const neg = facts.find((f) => f.card.tone < 0), pos = facts.find((f) => f.card.tone > 0);
    const theme = lv.dots <= 2 ? neg || pos : lv.dots >= 4 ? pos || neg : neg && facts[0] && neg.x.w >= 0.5 * facts[0].x.w ? neg : facts[0];
    const ar = (f) => ({ 財務: '錢', 自我: '自己的狀態' }[f.c] || AC.area[f.c]);
    if (!theme) return { s1: `${W}整體${lv.name}。大環境比較平穩，沒有特別強的助力或壓力，照自己的步調安排就好。`, p2: '' };
    const tm = tmOf(theme.c, theme);
    const lk = fresh(theme.card.lk), dd = fresh(theme.card.dd), sg = seen.includes(theme.card.sg) ? '' : theme.card.sg;
    const s1 = `${W}${lv.name ? `整體${lv.name}，` : ''}最主要的課題在${ar(theme)}：${tm}。${lk}` + (sg ? `早期的訊號是${sg}${dd ? `；這時候${dd}` : '。'}` : dd ? `${W === '這十年' ? '這幾年' : '這一年'}${dd}` : '');
    const catTh = (c) => { const cs = facts.filter((f) => f.c === c), t0 = cs[0], n0 = cs.find((f) => f.card.tone < 0); return n0 && t0 && n0.x.w >= 0.5 * t0.x.w ? n0 : t0; };
    const other = [...new Set(facts.map((f) => f.c))].filter((c) => c !== theme.c).map(catTh).filter((f) => f && Math.sign(f.card.tone) === -Math.sign(theme.card.tone || 1)).filter((f, i, a) => a.findIndex((g) => g.c === f.c) === i).slice(0, 2);
    const p2 = other.length ? (theme.card.tone < 0 ? `另一方面，${ar(other[0])}比較順：${other[0].card.th}。` : `要留意的是${ar(other[0])}：${other[0].card.th}。`) + (other[1] ? `${ar(other[1])}也${theme.card.tone < 0 ? '是，' : '要多花一點心思，'}${other[1].card.th}。` : '') : '';
    return { s1, p2 };
  };
  const firstS = (h) => { if (h.slow) { const cl = clsOf({ asp: h.aspect, body: h.body }), k = cl && SC.asp[`${h.body}|${cl}|${h.point}`]; if (k) return k.th; } return hitSentence(h).split('。')[0]; };
  const TERMX = /[太水金火木土]星|天王|海王|冥王|月亮|上升|天頂|出生|合相|四分|對沖|三分|六合|回歸/;
  /** 流月：這個月容易遇到什麼，哪幾天適合做什麼 */
  const PM = {
    openSlow: ['這個月{a}開始進入一段比較長的時期：{th}。', '從這個月起，{a}這一塊會持續好幾個月：{th}。'],
    openP: ['這個月{a}有幾天比較順。', '{a}這個月比較順手的日子比較多。'],
    openN: ['這個月{a}有幾天要多留意。', '{a}這個月有要小心的日子。'],
    openM: ['這個月{a}有比較順的日子，也有要小心的日子。', '{a}這個月順的和卡的日子都有，分開來看比較清楚。'],
    openQ: ['這個月{a}沒有特別大的事，比較值得注意的是：'],
  };
  const dayW = (x) => (x.date0 ? `${x.date0.getDate()} 日前後` : x.when === AC.whole.month ? '整個月' : x.when);
  const proseM = (c, its, page) => {
    const k = page.i++, pick = (arr, n = k) => arr[(page.seed + n) % arr.length];
    const a = { 財務: '錢', 自我: '自己' }[c] || AC.area[c];
    const sp = (x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2').replace(/(\d)([\p{Script=Han}])/gu, (m, p1, p2) => (p2 === '年' || p2 === '月' || p2 === '日' ? m : `${p1} ${p2}`)).replace(/  +/g, ' ');
    const rest = (x) => (x.text.split('：').slice(1).join('：') || x.first || x.gist || '').replace(/。$/, '');
    const slow = its.map((x) => ({ x, card: cardOf(x) })).filter((f) => f.card).sort((p, q) => q.x.w - p.x.w)[0];
    // 整個月的背景：新進入的長期影響、金星走的宮位、逆行
    const ctx = [];
    if (slow) ctx.push(pick([`從這個月起，${a}會進入一段持續好幾個月的時期：`, `${a}這個月開始一段比較長的影響：`, `這個月起的好幾個月，${a}的重點是`, `接下來幾個月，${a}要面對的是`], page.mi = (page.mi || 0) + 1) + `${slow.card.th}。${slow.card.lk[(page.seed + k) % slow.card.lk.length]}${slow.card.dd[0]}`);
    for (const x of its) {
      if (x.venus) ctx.push(`這個月${rest(x)}。`);
      else if (x.vr) ctx.push(`${x.r && x.when !== AC.whole.month ? x.when + '起，' : '這個月'}${SC.vr.lk}；${SC.vr.dd}。`);
      else if (x.flowR) ctx.push(`${x.when === AC.whole.month ? '這個月' : x.when + '起，'}${SC.mr[c].lk}，${SC.mr[c].dd}。`);
    }
    // 日子：只留分量最重的兩三天，寫原因
    const fast = its.filter((x) => x.body && !x.slow && !x.rulerOf).sort((p, q) => q.w - p.w);
    const keep = fast.slice(0, ctx.length ? 2 : 3);
    if (!keep.length && !ctx.length) { const lu = its.find((x) => x.flowText && x.d && /新月|滿月/.test(x.text)); if (lu) return [sp(`這個月${a}沒有特別大的事。${new Date(lu.d).getDate()} 日前後${lu.text.match(/新月|滿月/)[0]}，${rest(lu)}。`)]; return [sp(`這個月${a}沒有特別大的事，照今年的大方向走就好。`)]; }
    const days = [];
    for (const x of keep.sort((p, q) => (p.d || 0) - (q.d || 0))) {
      const day = dayW(x), t = rest(x), o = days.find((y) => y.day === day);
      if (o) o.t.push(t); else days.push({ day, t: [t], sg: x.asp === '合' ? 0 : Math.sign(x.tone || x.face || 0) });
    }
    const DW = { 1: ['{d}比較順，', '{d}適合主動：'], '-1': ['{d}要多留意，', '{d}要放慢一點：'], 0: ['{d}，', '{d}，'] };
    const dl = days.map((y, j) => pick(DW[y.sg] || DW[0], k + j).replace('{d}', y.day) + y.t.join('；') + '。').join('');
    const out = [];
    if (ctx.length) { if (slow && ctx.length > 1) { out.push(ctx[0]); out.push(ctx.slice(1).join('') + dl); } else { out.push(ctx.join('')); if (dl) out.push(dl); } }
    else out.push(`這個月${a}最值得記下的是這${days.length > 1 ? '幾天' : '一天'}。` + dl);
    return out.map(sp);
  };
  /** 把加長的小段接到每一類：結論、主軸、時間怎麼走、節奏、具體做法 */
  const deepen = (cats, kind, { mains = {}, vals = {}, whys = {}, rhythmT, unitR, base = 1, seed0 = 0 }) => {
    const L = DP.label[kind], told = new Set(), whole = AC.whole[kind];
    const page = { i: 0, seed: seed0 % 4, y0: seed0, flowSeen: new Set(), tpl: new Set() };
    for (const c of cats) {
      if (c.flat && SC.quiet?.[c.key] && kind !== 'month') { const old = c.paras[0], W1 = old.split('沒有')[0]; c.paras = [SC.quiet[c.key].replace('{W}', W1)]; c.basis = [{ when: '依據', lines: [old] }]; c.n = 1; delete c._x; continue; }
      if (c.flat || !c._x) { delete c._x; continue; }
      const { its, pr, nr, sp, tops } = c._x;
      const main = [bgLine(c.key, its.filter((x) => x.when !== whole || x.rulerOf), kind === 'decade' ? '這十年' : '今年'), ...(mains[c.key] || []),
        ...its.filter((x) => x.when === whole && !x.sky && !x.aux).sort((a, z) => z.w - a.w).slice(0, 2).map((x) => (x.house ? `${x.house.b}${kind === 'decade' ? '這十年' : '整年'}走你的${houseTag(x.house.h)}：${x.house.th.split('。')[0]}。` : `${x.why}：${x.first}。`))].filter(Boolean).join('');
      const flow = flowOf(its, whole, told, kind === 'year' ? 6 : 4, kind !== 'decade', tops);
      const todo = [c.head[1], its.some((x) => x.flowR) ? DP.todoRetro[c.key] : '', its.some((x) => x.flowE) ? DP.todoEclipse[c.key] : ''].filter(Boolean).join('');
      const extra = [];
      if (L.main && main) extra.push({ when: L.main, lines: [sp(main)] });
      const flow1 = sp(flow).split(/(?<=。)/).filter((q) => q && !page.flowSeen.has(q));
      flow1.forEach((q) => page.flowSeen.add(q));
      if (flow1.length) extra.push({ when: L.flow, lines: [flow1.join('')] });
      if (L.rhythm && vals[c.key]) extra.push({ when: L.rhythm, lines: [rhythmOf(vals[c.key], pr, nr, unitR, rhythmT, AC.area[c.key], base, whys[c.key], its, whole)] });
      c.more = extra;
      c.basis = [...(c.basis || []), ...extra];
      c.n = c.basis.reduce((a2, g) => a2 + g.lines.length, 0);
      c.todo = sp(todo);
      const pr0 = kind === 'month' ? proseM(c.key, its, page) : proseA(c.key, its, kind, page);
      c.paras = pr0 && pr0.length ? pr0 : [c.head[0], c.head[1]];
      delete c._x;
    }
    return cats;
  };
  /** 這一年每一類每個月的行運分數 */
  const shortWhy = (h) => `${S.ZH[h.body]}${h.pts > 0 ? '跟你的' + S.ZH[h.point] + '形成順的角度' : '跟你的' + S.ZH[h.point] + '形成有壓力的角度'}`;
  /** 每一類每一段的分數，和那一段最重的順、壓力各一組（節奏裡補原因用） */
  const tally = (lists) => {
    const vals = Object.fromEntries(CATS.map((c) => [c, lists.map(() => 0)])), whys = Object.fromEntries(CATS.map((c) => [c, lists.map(() => ({}))]));
    lists.forEach((items, i) => {
      const best = {};
      for (const h of items) {
        const c = catOfHit(h); vals[c][i] += h.pts || 0;
        const k = c + (h.pts > 0 ? 'p' : 'n');
        if (h.pts && (!best[k] || Math.abs(h.pts) > Math.abs(best[k].pts))) best[k] = h;
      }
      for (const [k, h] of Object.entries(best)) whys[k.slice(0, -1)][i][k.slice(-1)] = shortWhy(h);
    });
    return { vals, whys };
  };
  const catMonths = (y) => tally([...Array(12)].map((_, mo) => period(y, mo).s?.items || [])).vals;
  /** 人生週期（木星回歸、土星四分自己…）在這段時間精準的日期 */
  const cyclesIn = (from, to) => (natal ? S.slowDecade(A, natal, from, to, ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']).aspects.filter((a) => a.cycle) : []);
  /** full：重點框寫完整的說明；short：六類只寫名稱、要留意的那半句和本命位置，免得同一頁寫兩次 */
  const cycleLine = (a, full = true, dfmt = md) => {
    const nb = body0(a.body), dates = dfmt === 'ym' ? a.passes.map((p, i) => (i && a.passes[i - 1].date.getFullYear() === p.date.getFullYear() ? `${p.date.getMonth() + 1} 月` : `${p.date.getFullYear()} 年 ${p.date.getMonth() + 1} 月`)).join('、') : a.passes.map((p) => dfmt(p.date)).join('、'), tx = t.decade.cycle[`${a.body}-${a.angle}`];
    const own = nb?.house && a.angle === 0 ? DP.cycleOwn.replace('{b}', S.ZH[a.body]).replace('{tag}', houseTag(nb.house)).replace('{s}', AC.short[nb.house]) : '';
    const sep = dfmt === 'ym' ? '' : ' ';
    if (full) return `${dates}${sep}前後是${tx}`;
    const [name, rest] = tx.split('：');
    return `${dates}${sep}前後是${name}，${rest.replace(/。$/, '').split('，').pop()}。${own}`;
  };
  return {
    id: 'astro', name: '星座', hasChart: !!natal, chart: natal, texts: t, levelTables: [['流年', S.YEAR_LEVELS], ['流月', S.MONTH_LEVELS]],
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
      let moreFastV = 0;
      const bag = astroBag();
      const tail = [];
      // 同一顆行星的宮位只在第一次出現時寫
      for (const h of fast) {
        const c = catOfHit(h);
        if (c === '感情') continue;
        const w = shown.has(h.body + whereNow(h)) ? '' : whereNow(h); shown.add(h.body + whereNow(h));
        bag.add(c, hitItem(h, xun(h.date), `${hitLabel(h)}${w}：${hitSentence(h)}`));
      }
      const LOVE_RANK = { Mars: 0, Moon: 1, Sun: 2, ASC: 3, Venus: 1 };
      const other = (x) => (x.body === 'Venus' ? x.point : x.body);
      const extraV = allFast.filter((x) => !fast.includes(x) && (x.body === 'Venus' || x.point === 'Venus') && LOVE_RANK[other(x)] !== undefined).sort((a, b) => LOVE_RANK[other(a)] - LOVE_RANK[other(b)]).slice(0, 2).sort((a, b) => a.date - b.date);
      moreFastV = extraV.length;
      for (const h of [...fast.filter((x) => catOfHit(x) === '感情'), ...extraV].sort((a, b) => a.date - b.date)) {
        const it = hitItem(h, xun(h.date), `${hitLabel(h)}${h.body === 'Venus' ? '' : whereNow(h)}：${hitSentence(h)}`);
        bag.add('感情', it);
        // 單身、有伴跟結論同一個方向：結論不當壓力的相位不拿來寫
        if (it.tone) { const tl = tailOfHit(h); bag.love(tl.s, tl.p, 3 - Math.min(2.9, Math.abs(h.pts || 0))); }
      }
      for (const h of slowNew) { const c = catOfHit(h), it = hitItem(h, WHOLE_M, `${hitLabel(h)}（這個月開始，會持續好幾個月）：${hitSentence(h)}`); bag.add(c, it); if (c === '感情' && it.tone) { const tl = tailOfHit(h); bag.love(tl.s, tl.p, 1); } }
      // 金星這個月大多在哪一宮（沒有宮位就看星座的元素）
      const vMid = S.lonOf(A, 'Venus', new Date(p.y, p.mo, 15));
      if (hasH()) {
        const vh = natal.house(vMid), V = AC.venusHouse[vh], rest = V.t.replace(/^金星在你的第 \d+ 宮，/, '');
        bag.add('感情', { ...WHOLE_M, tone: 0, w: 0.3, venus: true, text: `金星在${houseTag(vh)}：${rest}`, gist: gistOf(rest), why: `金星整個月走在你的${houseTag(vh)}` }); bag.love(V.s, V.p, 6);
      } else {
        const el = S.elementOf(vMid), V = AC.venusSign[el], rest = V.t.replace(/^[^，]*，/, '');
        bag.add('感情', { ...WHOLE_M, tone: 0, w: 0.3, venus: true, text: V.t, gist: gistOf(rest), why: `金星這個月走在${el}象星座` }); bag.love(V.s, V.p, 6);
      }
      const vr = venusRetro(p.start, p.end);
      if (vr) { bag.add('感情', { ...(vr.from && vr.from >= p.start ? xun(vr.from) : WHOLE_M), d: +(vr.from || p.start), tone: -1, w: 1, vr: true, text: retroLine(vr), gist: '感情和花費容易反覆', why: '金星逆行', flowText: venusFlow(vr, '月初', '月底') }); bag.love(AC.tail.retro.s, AC.tail.retro.p, 0); }
      for (const e of evs.filter((x) => (x.kind === 'new' || x.kind === 'full') && hasH())) {
        const hs = natal.house(S.lonOf(A, 'Moon', e.date)), lt = t.lunation[e.kind][hs];
        bag.add(AC.house[hs], { ...xun(e.date), d: +e.date, tone: 0, w: 0.2, text: `${md(e.date)} ${e.kind === 'new' ? '新月' : '滿月'}在你的${houseTag(hs)}：${lt}`, gist: gistOf(lt), why: '', flowText: `${md(e.date)} ${e.kind === 'new' ? '新月' : '滿月'}落在你的${houseTag(hs)}，${lt}` });
      }
      if (moreFast - moreFastV > 0) tail.push(`另外還有 ${moreFast - moreFastV} 組比較小的快行星相位，列在計分明細。`);
      if (slowOld.length) tail.push(`從前幾個月延續的背景：${slowOld.map(hitLabel).join('、')}。這幾組影響比較長，解讀在流年。`);
      tail.push(...retroParas(evs, p.y, p.mo).filter((x) => !x.startsWith('金星')));
      const msky = skyIn(p.start, p.end);
      addSky(bag, { mr: msky.mr.map((r) => ({ ...r, to: r.to && r.to < p.end ? r.to : null })), ecl: [] }, (a) => (a && a >= p.start ? xun(a) : WHOLE_M), '月初', '月底');
      const co = catOut(bag, '這個月', false, p.id, 'month');
      deepen(co.cats, 'month', { seed0: p.mo + p.y });
      // 重點框加一句：這個月最適合主動、要放慢的日子
      const dayOf = (arr) => arr.map((h) => `${md(h.date)} 前後（${AC.area[catOfHit(h)]}）`).join('、');
      const goodD = allFast.filter((h) => h.pts > 0).sort((a, z) => z.pts - a.pts).slice(0, 2).sort((a, z) => a.date - z.date);
      const badD = allFast.filter((h) => h.pts < 0).sort((a, z) => a.pts - z.pts).slice(0, 2).sort((a, z) => a.date - z.date);
      const mMore = goodD.length && badD.length ? DP.mKey.replace('{p}', dayOf(goodD)).replace('{n}', dayOf(badD)) : goodD.length ? DP.mKeyP.replace('{p}', dayOf(goodD)) : badD.length ? DP.mKeyN.replace('{n}', dayOf(badD)) : '';
      const rs = ['Mercury', 'Venus', 'Mars'].filter((b) => evs.some((e) => e.body === b) || S.skyAt(A, new Date(p.y, p.mo, 1)).retro.includes(b));
      const byBody = new Map();
      for (const h of slowNew) { if (!byBody.has(h.body)) byBody.set(h.body, []); if (!byBody.get(h.body).includes(h.point)) byBody.get(h.body).push(h.point); }
      const newPts = [...new Set([...byBody].slice(0, 2).flatMap(([, pts]) => pts.slice(0, 2)))];
      const sn = byBody.size ? `另外${newPts.map((x) => `「${t.points[x]}」`).join('和')}從這個月開始受影響，會持續好幾個月。` : '';
      const ar = areaSplit(p.s.items), wl = whyLevel(p.s, [...fast, ...extraV, ...slowNew]);
      const ftop = (sg) => [...allFast].filter((h) => Math.sign(h.pts) === sg && !TERMX.test(firstS(h))).sort((a, z) => Math.abs(z.pts) - Math.abs(a.pts))[0];
      const fN = ftop(-1), fP = ftop(1), lv = p.s.level;
      const slowM = slowNew.map((h) => ({ h, k: SC.asp[`${h.body}|${clsOf({ asp: h.aspect, body: h.body })}|${h.point}`] })).filter((x) => x.k)[0];
      const summary = `這個月整體${lv.name}。` + (slowM ? `從這個月起，${AC.area[catOfHit(slowM.h)]}的課題是${SC.tmc?.[catOfHit(slowM.h)]?.[`${slowM.h.body}|${clsOf({ asp: slowM.h.aspect, body: slowM.h.body })}`] || slowM.k.th}，會持續好幾個月。` : lv.dots <= 2 && fN ? `最需要注意的是${AC.area[catOfHit(fN)]}。` : lv.dots >= 4 && fP ? `最順的是${AC.area[catOfHit(fP)]}。` : '') + (rs.length ? rs.map((b) => t.retroShort[b]).join('；') + '。' : '');
      const cl1 = (h) => firstS(h).split('，')[0].replace(new RegExp(`^${AC.area[catOfHit(h)]}上`), '');
      const mMore2 = [fP ? `最適合主動的是 ${fP.date.getDate()} 日前後，${AC.area[catOfHit(fP)]}上${cl1(fP)}` : '', fN ? `要放慢一點的是 ${fN.date.getDate()} 日前後，${AC.area[catOfHit(fN)]}上${cl1(fN)}` : ''].filter(Boolean).join('；') + (fP || fN ? '。' : '');
      const basis = [...ar.basis, ...wl.basis, ...(byBody.size ? [`這個月開始的影響：${slowNew.map(hitLabel).slice(0, 3).join('、')}`] : []), ...(rs.length ? [`${rs.map((b) => S.ZH[b]).join('、')}逆行`] : [])].join('；') || '這個月沒有明顯的相位';
      return { ...base, note: natal?.cusps ? t.monthNote : t.monthNote.replace(/，括號是[^。]*。/, '。'), level: p.s.level, score: p.s.score, summary, summaryMore: mMore2 ? [mMore2.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2')] : [], summaryFold: mMore ? [mMore.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2')] : basis ? [''] : [], basis, paras: [], cats: co.cats, flat: co.flat, tail, items: withBase(p.s) };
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
      const dom = (h) => `第 ${h} 宮`;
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
      const bag = astroBag();
      const items = [], big = [];
      const usedAsp = new Set();
      for (const a of dec.aspects) {
        const dates = a.passes.map((p, i) => `${i && p.date.getFullYear() === a.passes[i - 1].date.getFullYear() ? `${p.date.getMonth() + 1}/${p.date.getDate()}` : ymd2(p.date)}${p.retro ? '（逆行）' : ''}`).join('、');
        const cls = { 0: 'conj', 60: 'soft', 120: 'soft', 90: 'sq', 180: 'opp' }[a.angle];
        const text = a.cycle ? D.cycle[`${a.body}-${a.angle}`] : `${D.asp[a.body][cls]}${D.pt[a.body === 'Jupiter' || cls === 'soft' ? 'easy' : 'hard'][a.point]}`;
        const label = a.cycle ? `${S.ZH[a.body]}${a.aspect}本命${S.ZH[a.body]}` : `${S.ZH[a.body]}${a.aspect}本命${S.ZH[a.point]}`;
        if (!a.cycle) big.push({ start: a.passes[0].date, end: a.passes[a.passes.length - 1].date, label, text, easy: cls === 'soft' || (a.body === 'Jupiter' && cls === 'conj') ? true : a.body === 'Jupiter' ? null : false });
        const cat = a.cycle ? '自我' : AC.point[a.point];
        // 同一類裡同一種行星相位的說法只寫一次，第二次起只寫碰到的點
        const ak = `${cat}|${a.body}|${cls}`, aspT = a.cycle ? '' : D.asp[a.body][cls];
        const body = a.cycle ? text : usedAsp.has(ak) ? D.pt[a.body === 'Jupiter' || cls === 'soft' ? 'easy' : 'hard'][a.point] : text;
        usedAsp.add(ak);
        const tone = a.cycle ? (a.body === 'Jupiter' ? 1 : -1) : cls === 'soft' || (a.body === 'Jupiter' && cls === 'conj') ? 1 : a.body === 'Jupiter' ? 0 : -1;
        const w = a.cycle ? 1 : a.body === 'Jupiter' || a.body === 'Saturn' ? 2 : 1.5;
        const plainAng = a.cycle ? '' : cls === 'soft' ? '形成順的角度' : cls === 'conj' ? '合在一起' : a.body === 'Jupiter' ? '形成有張力的角度' : '形成有壓力的角度';
        const fx = a.cycle ? { why: text.split('：')[0], first: text.split('：')[1].replace(/。$/, '').split('，').pop() } : { why: `${S.ZH[a.body]}跟你的${S.ZH[a.point]}${plainAng}`, first: body.split('。')[0] };
        items.push({ date: a.passes[0].date, cat, it: { ...yLabel(a.passes[0].date.getFullYear(), a.passes[a.passes.length - 1].date.getFullYear()), d: +a.passes[0].date, tone, w, body: a.cycle ? null : a.body, pt: a.cycle ? null : a.point, asp: a.aspect, slow: true, ...fx, cyc: !!a.cycle, ex: dates.replace(/（逆行）/g, ''), text: `${label}：${body}最強在 ${dates}。`, gist: a.cycle ? text.split('，').pop().replace(/。$/, '') : gistOf(D.pt[a.body === 'Jupiter' || cls === 'soft' ? 'easy' : 'hard'][a.point]) }, love: !a.cycle && a.point === 'Venus' ? AC.tail[a.body === 'Jupiter' || cls === 'soft' ? 'soft' : a.body] : null });
      }
      // 慢行星經過各宮的期間
      if (natal.cusps) for (const sp of dec.planets) {
        const segs = []; let cur = { h: sp.start.house, from: new Date(y0, 0, 1) };
        for (const e of sp.events) if (e.kind === 'house') { segs.push({ ...cur, to: e.date }); cur = { h: e.value, from: e.date }; }
        segs.push({ ...cur, to: null });
        const hs = [...new Set(segs.map((g) => g.h))];
        for (const h of hs) {
          const sg = segs.filter((g) => g.h === h), th = t.transitHouse[sp.body][h];
          const st = sg[0].from.getFullYear() === y0 && sg[0].from.getMonth() === 0 && sg[0].from.getDate() === 1, last = sg[sg.length - 1].to;
          const wl = st && !last ? { when: AC.whole.decade, g: 0 } : yLabel(sg[0].from.getFullYear(), last ? last.getFullYear() : y0 + 9);
          items.push({ date: sg[0].from, cat: AC.house[h], it: { ...wl, d: +sg[0].from, tone: houseTone(sp.body), w: houseW(sp.body), text: `${S.ZH[sp.body]}走${houseTag(h)}：${th}`, gist: gistOf(th), house: { b: S.ZH[sp.body], h, th, hb: sp.body } }, love: h === 5 || h === 7 ? AC.tail[sp.body === 'Jupiter' ? 'soft' : sp.body] : null, house: true });
        }
      }
      items.sort((a, b) => a.date - b.date);
      for (const it of items) { bag.add(it.cat, it.it); if (it.love) bag.love(it.love.s, it.love.p, (it.house ? 3 : 2) - it.it.w / 10); }
      const co = catOut(bag, '這十年', true, String(y0), 'decade');
      const yss = Array.from({ length: 10 }, (_, i) => S.yearScore(A, natal, y0 + i));
      const years = yss.map((ys, i) => ({ y: y0 + i, score: ys.score, level: ys.level }));
      const { vals, whys } = tally(yss.map((ys) => ys.items));
      const mains = {};
      for (const a of dec.aspects.filter((x) => x.cycle)) { const nb = body0(a.body); (mains[nb?.house ? AC.house[nb.house] : '自我'] = mains[nb?.house ? AC.house[nb.house] : '自我'] || []).push(cycleLine(a, false, 'ym')); }
      deepen(co.cats, 'decade', { mains, vals, whys, rhythmT: [DP.rhythmY, DP.rhythmYP, DP.rhythmYN, DP.rhythmYFlat], unitR: '年', base: y0, seed0: y0 });
      const cyc = dec.aspects.filter((a) => a.cycle);
      const more = cyc.length ? [`${DP.decMain}${cyc.slice(0, 3).map((a) => cycleLine(a, true, ymd2)).join('')}`] : [];
      // 重點：比較順、比較費力的年份，和最近一次分量最重的相位
      const best = [...years].filter((x) => x.level.dots >= 4).sort((a, b) => b.score - a.score).slice(0, 2).map((x) => x.y).sort();
      const hard = [...years].filter((x) => x.level.dots <= 2).sort((a, b) => a.score - b.score).slice(0, 2).map((x) => x.y).sort();
      const next = big.filter((x) => x.end >= new Date()).sort((a, b) => a.start - b.start);
      const pickB = (easy) => next.find((x) => x.easy === easy);
      const say = (x) => `${x.start.getFullYear()}${x.end.getFullYear() !== x.start.getFullYear() ? `–${x.end.getFullYear()}` : ''} 年：${x.text}`;
      const g1 = pickB(true), h1 = pickB(false);
      const dLead = boxLead(boxFacts(bag), { dots: 3, name: '' }, '這十年', co.cats.flatMap((c) => c.paras || []).join(''));
      const yWhy = (yy, sg) => { const i = yy - y0, c = CATS.map((cc) => ({ cc, v: vals[cc][i] * sg })).sort((p, q) => q.v - p.v)[0]; const w = c && c.v > 0 ? whys[c.cc][i][sg > 0 ? 'p' : 'n'] : ''; return c && c.v > 0 ? `${yy} 年${({ 財務: '錢的事', 自我: '自己的狀態' }[c.cc] || AC.area[c.cc])}${sg > 0 ? '比較順' : '比較吃力'}${w ? `（${w.replace(/。$/, '')}）` : ''}` : `${yy} 年${sg > 0 ? '整體比較順' : '整體比較吃力'}`; };
      const yrsLine = (best.length || hard.length ? [...best.map((yy) => yWhy(yy, 1)), ...hard.map((yy) => yWhy(yy, -1))].join('；') + '。' : '十年裡沒有特別突出的順年或費力的年份。')
        + (g1 && h1 && say(g1).split('：')[0] === say(h1).split('：')[0] ? `${say(g1).split('：')[0]}是接下來的轉折，好的和要準備的同時出現：一方面${g1.text.replace(/。$/, '')}；另一方面${h1.text}` : (g1 ? `接下來的機會在 ${say(g1)}` : '') + (h1 ? `要先準備的在 ${say(h1)}` : ''));
      const basis = [g1 ? `機會：${g1.label}` : '', h1 ? `要準備的：${h1.label}` : ''].filter(Boolean).join('；');
      return { title: '未來十年行運', sub: `${y0}–${y0 + 9}`, summary: dLead.s1.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2'), summaryMore: [dLead.p2, yrsLine].filter(Boolean).map((x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2')), summaryFold: more.map((x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2')), basis, intro, planets, cats: co.cats, years };
    },
    year(y) {
      const ps = [...Array(12)].map((_, i) => period(y, i));
      const ys = natal ? S.yearScore(A, natal, y) : null;
      const sps = S.slowPlanetsOfYear(A, natal, y, natal?.cusps ? ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'] : ['Jupiter', 'Saturn']).map((sp) => ({ sp, ...slowYearText(sp) }));
      // 慢行星時間表：每顆行星一句代表什麼（宮位管什麼只在第一次出現時寫），換座換宮的日期收起來
      const told = new Set();
      const planets = sps.map((x) => {
        const fresh = x.houses.map((q) => q.h).filter((q) => !told.has(q));
        fresh.forEach((q) => told.add(q));
        const intro = x.sp.hasHouses ? `${t.slowLine[x.sp.body]}${fresh.length ? `${fresh.map((q) => `第 ${q} 宮管${t.houseDomain[q]}`).join('；')}。` : ''}` : `${t.slow[x.sp.body]}。`;
        return { body: x.sp.body, name: S.ZH[x.sp.body], intro, lines: x.lines };
      });
      const paras = [];
      let cats = null, flat = null, more = [], yBox = null;
      if (ys) {
        const bag = astroBag();
        for (const { sp, houses } of sps) for (const hh of houses) {
          const th = t.transitHouse[sp.body][hh.h];
          bag.add(AC.house[hh.h], { ...mLabel(hh.m1, hh.m2), d: hh.m1, tone: houseTone(sp.body), w: houseW(sp.body), text: `${S.ZH[sp.body]}走${houseTag(hh.h)}：${th}`, gist: gistOf(th), house: { b: S.ZH[sp.body], h: hh.h, th, hb: sp.body } });
          if (hh.h === 5 || hh.h === 7) { const tl = AC.tail[sp.body === 'Jupiter' ? 'soft' : sp.body]; bag.love(tl.s, tl.p, 3); }
        }
        // 計分用到的相位全部寫出來：流月頁會說「解讀在流年」，這裡少寫就對不起來
        let retro = false;
        for (const h of [...ys.items].sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts))) {
          const c = catOfHit(h), when = yearDates(h, y);
          if (when.retro) retro = true;
          const it = hitItem(h, when, `${hitLabel(h)}：${hitSentence(h)}${when.text}`);
          bag.add(c, it);
          if (c === '感情' && it.tone) { const tl = tailOfHit(h); bag.love(tl.s, tl.p, 2); }
        }
        if (retro) paras.push(t.retroNote);
        // 宮主星被碰到：例如天頂在天秤，金星是事業宮的宮主星，金星的相位也算進工作
        if (hasH()) for (const c of Object.keys(DP.home)) {
          const hh = DP.home[c], r = RULER[S.signOf(natal.cusps[hh - 1])];
          for (const h of ys.items.filter((x) => x.point === r && catOfHit(x) !== c)) {
            const when = yearDates(h, y), it = hitItem(h, when, `${hitLabel(h)}（${S.ZH[r]}是第 ${hh} 宮的宮主星）：${hitSentence(h)}${when.text}`);
            bag.add(c, { ...it, w: it.w * 0.5, aux: true, rulerOf: { r, h: hh, c } });
          }
        }
        const vr = venusRetro(new Date(y, 0, 1), new Date(y + 1, 0, 1));
        if (vr) { bag.add('感情', { ...mLabel(vr.from && vr.from.getFullYear() === y ? vr.from.getMonth() + 1 : 1, vr.to && vr.to.getFullYear() === y ? vr.to.getMonth() + 1 : 12), d: +(vr.from || 0), tone: -1, w: 1, vr: true, text: retroLine(vr), gist: '感情和花費容易反覆', flowText: venusFlow(vr) }); bag.love(AC.tail.retro.s, AC.tail.retro.p, 1); }
        const sky = skyIn(new Date(y, 0, 1), new Date(y + 1, 0, 1));
        addSky(bag, sky, (a, z) => mLabel(a ? a.getMonth() + 1 : 1, z ? z.getMonth() + 1 : 12));
        ({ cats, flat } = catOut(bag, '今年', true, String(y), 'year'));
        // 主軸：人生週期放在那顆行星本命所在宮的類別；小限放在輪到那一宮的類別
        const mains = {}, addM = (c, x) => { (mains[c] = mains[c] || []).push(x); };
        const cyc = cyclesIn(new Date(y, 0, 1), new Date(y + 1, 0, 1));
        for (const a of cyc) { const nb = body0(a.body); addM(nb?.house ? AC.house[nb.house] : '自我', cycleLine(a, false)); }
        const pf = prof(y);
        if (pf && hasH()) addM(AC.house[pf.b], DP.profIn.replace('{when}', pf.a === pf.b ? '' : `${pf.bd} 生日後`).replace('{h}', pf.b).replace('{s}', AC.short[pf.b]).replace('{a}', DP.eclipseArea[pf.b]));
        const tm = tally([...Array(12)].map((_, mo) => period(y, mo).s?.items || []));
        deepen(cats, 'year', { mains, vals: tm.vals, whys: tm.whys, rhythmT: [DP.rhythm, DP.rhythmP, DP.rhythmN, DP.rhythmFlat], unitR: '月', seed0: y });
        // 重點框加長：主軸、時間怎麼走、最該把握和留意的月份
        const sp2 = (x) => x.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2').replace(/(\d)([\p{Script=Han}])/gu, (m, a, b2) => (b2 === '年' || b2 === '月' || b2 === '日' ? m : `${a} ${b2}`));
        const mainS = [...cyc.map((a) => cycleLine(a))];
        if (pf) {
          mainS.push((pf.a === pf.b ? DP.profSame : DP.prof).replace('{bd}', pf.bd).replace('{a}', pf.a).replace('{sa}', AC.short[pf.a]).replace('{b}', pf.b).replace('{sb}', AC.short[pf.b]).replace('{lord}', S.ZH[pf.lord]));
          const lh = ys.items.filter((h) => h.body === pf.lord).sort((a, b2) => Math.abs(b2.pts) - Math.abs(a.pts))[0];
          const lsp = sps.find((x) => x.sp.body === pf.lord);
          if (lh || lsp) mainS.push(DP.lordSlow.replace('{lord}', S.ZH[pf.lord]).replace('{x}', lh ? hitWhy(lh) : `它今年走在你的${houseTag(lsp.houses[0]?.h || lsp.sp.start.house)}`));
          else if (!['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'].includes(pf.lord)) {
            const rr = pf.lord === 'Mercury' ? sky.mr : [];
            mainS.push(DP.lordFast.replace('{lord}', S.ZH[pf.lord]).replace('{retro}', rr.length ? DP.lordRetro.replace('{d}', rr.map((r) => `${r.from ? md(r.from) : '年初'}–${r.to ? md(r.to) : '年底'}`).join('、')) : DP.lordNone));
          }
        }
        if (!mainS.length) {
          const top = [...ys.items].sort((a, b2) => Math.abs(b2.pts) - Math.abs(a.pts)).slice(0, 2);
          mainS.push(...top.map((h) => `${hitWhy(h)}，影響最大的是${AC.area[catOfHit(h)]}。`));
        }
        const flowS = [];
        for (const { sp } of sps.filter((x) => x.sp.body === 'Jupiter' || x.sp.body === 'Saturn')) for (const e of sp.events.filter((e) => e.kind === 'house' && !e.back)) flowS.push(DP.sumIngress.replace('{d}', md(e.date)).replace('{b}', S.ZH[sp.body]).replace('{tag}', houseTag(e.value)).replace('{x}', t.transitHouse[sp.body][e.value].split('。')[0] + '。'));
        if (sky.ecl.length) {
          const hs = [...new Set(sky.ecl.map((e) => e.h))].sort((a, b2) => a - b2);
          const axis = hs.length <= 2 && (hs.length === 1 || hs[1] - hs[0] === 6);
          flowS.push(axis ? DP.sumEclipse.replace('{n}', sky.ecl.length).replace('{tags}', hs.map((h) => `第 ${h} 宮`).join('、')).replace('{a}', hs.map((h) => DP.eclipseArea[h]).join('、')) : DP.sumEclipseMix.replace('{tags}', hs.map((h) => `第 ${h} 宮（${AC.short[h]}）`).join('、')));
        }
        if (sky.mr.length) flowS.push(DP.sumRetro.replace('{tags}', sky.mr.map((r) => `第 ${r.h} 宮`).join('、')).replace('{a}', [...new Set(sky.mr.map((r) => DP.eclipseArea[r.h]))].join('、')));
        const cm = catMonths(y);
        const topCat = (mo, sign) => CATS.map((c) => ({ c, v: cm[c][mo] * sign })).sort((a, b2) => b2.v - a.v)[0];
        const good = ps.map((p, i) => ({ i, sc: p.score || 0 })).filter((x) => ps[x.i].level?.dots >= 4).sort((a, b2) => b2.sc - a.sc).slice(0, 1).sort((a, b2) => a.i - b2.i);
        const bad = ps.map((p, i) => ({ i, sc: p.score || 0 })).filter((x) => ps[x.i].level?.dots <= 2).sort((a, b2) => a.sc - b2.sc).slice(0, 1).sort((a, b2) => a.i - b2.i);
        const fm = (arr, sign) => arr.map((x) => { const tc = topCat(x.i, sign); return `${x.i + 1} 月${tc.v > 0 ? `（${AC.area[tc.c]}）` : ''}`; }).join('和');
        const key = good.length && bad.length ? DP.sumKey.replace('{p}', fm(good, 1)).replace('{n}', fm(bad, -1)) : good.length ? DP.sumKeyP.replace('{p}', fm(good, 1)) : bad.length ? DP.sumKeyN.replace('{n}', fm(bad, -1)) : '';
        more = [mainS.length ? `${DP.sumMain}${mainS.join('')}` : '', flowS.length ? `${DP.sumFlow}${flowS.join('')}` : '', key].filter(Boolean).map(sp2);
        {
          const bf = boxFacts(bag), lead = boxLead(bf, ys.level, '今年', cats.flatMap((c) => c.paras || []).join(''));
          const mItems = (i) => (period(y, i).s?.items || []);
          const why = (i, sg) => { const h = [...mItems(i)].filter((x) => Math.sign(x.pts) === sg && !TERMX.test(firstS(x))).sort((a, b2) => Math.abs(b2.pts) - Math.abs(a.pts))[0]; return h ? firstS(h) : ''; };
          const mj = (arr, sg) => { const g = []; for (const x of arr) { const r = why(x.i, sg), o = g.find((y) => y.r === r && r); if (o) o.m.push(x.i + 1); else g.push({ r, m: [x.i + 1] }); } return g.map((y) => `${y.m.join(' 月和 ')} 月${y.r ? `，${y.r}` : ''}`); };
          const gm = mj(good, 1), bm = mj(bad, -1);
          const p3 = [...gm.map((x) => whenLine(x, '')), ...bm.map((x) => whenLine('', x))].join('');
          yBox = { s1: sp2(lead.s1), more: [lead.p2, p3].filter(Boolean).map(sp2), basis: [...mainS, ...flowS].map(sp2) };
        }
      } else paras.push('設定生日後會顯示今年慢行星對你的參考等級。');
      let ysum = null, ybasis = '';
      const ybasis0 = (ar, wl, g) => [...(ar.text ? ar.basis : ['木星到冥王星這些慢行星，今年沒有跟你本命的行星形成相位']), ...wl.basis, ...(g ? [t.sumGap[g].basis] : [])].join('；');
      if (ys) {
        const dir = (lv) => (!lv ? 0 : lv.dots >= 4 ? 1 : lv.dots <= 2 ? -1 : 0);
        const up = ps.filter((p) => dir(p.level) > 0).length, down = ps.filter((p) => dir(p.level) < 0).length;
        const g = dir(ys.level) > 0 && down > up ? 'goodYear' : dir(ys.level) < 0 && up > down ? 'badYear' : null;
        const ar = areaSplit(ys.items), wl = whyLevel(ys, ys.items, '年份');
        ysum = `今年整體${ys.level.name}。${ar.text || '今年沒有特別強的助力或壓力，大環境比較平穩。'}${wl.text}${g ? t.sumGap[g].text : ''}${g ? t.sumGap[g].advice : t.sumAdvice[ys.level.name]}`;
        if (yBox) { ybasis = ybasis0(ar, wl, g); ysum = yBox.s1; more = yBox.more; }
        if (!yBox) ybasis = ybasis0(ar, wl, g);
      }
      return { title: `${y} 年`, sub: '以西曆月份計算', level: ys?.level, score: ys?.score, summary: ysum, summaryMore: more, summaryFold: yBox ? yBox.basis : [], basis: ybasis, paras, planets, cats, flat, items: ys ? withBase(ys) : [], periods: ps, barLabel: (p) => String(p.mo + 1) };
    },
    tag(date) {
      const sky = S.skyAt(A, date);
      const p = period(date.getFullYear(), date.getMonth());
      return { text: `太陽在${sky.sun}${sky.retro.map((r) => `・${S.ZH[r]}逆行中`).join('')}${p.level ? `・${p.level.name}` : ''}`, period: p };
    },
    rules: [
      '行星位置：astronomy-engine 計算地心黃經（回歸黃道）。選了出生地，就會依當地當年的時差和日光節約時間換算（資料來自 IANA 時區資料庫）；自己填經緯度的地點照你填的時區算。',
      '宮位：預設普拉西度制（Placidus），可在運勢分頁改成整宮制。出生地緯度太高、普拉西度制算不出宮頭時，自動改用整宮制。',
      '宮主星：用現代守護星（天蠍座看冥王星、水瓶座看天王星、雙魚座看海王星），只在有出生時間和地點、算得出宮位時顯示，只寫進本命解讀，不加減分數。',
      '本命點：太陽、水星、金星、火星；有出生時間加月亮；有時間和地點再加上升、天頂。',
      '快行星（太陽、水星、金星 ×0.5，火星 ×1）：當月剛好形成相位才算。慢行星（木星、土星 ×2，天王星、海王星、冥王星 ×1.5）：當月進到 2 度內就算。',
      '三分、六合加分；四分、對沖扣分，其中木星的四分、對沖只扣一半，因為木星帶來的是機會變多、但容易過頭；合相看行星：金星、木星加分，火星、土星、天王星、冥王星扣分，太陽、水星、海王星不加減。',
      '年度只看慢行星。',
      '個人平均校正（我們自己加的）：三分、六合比四分、對沖多，照原始分數大多數年份都會偏加分。所以先算你的星盤平常一年、一個月大約幾分（慢行星用 2012 到 2041 年平均），每年、每月都減掉它，等級說的就是「比你自己的平常順或費力」。流年和流月的相位數量不同，所以等級的分界也不同。',
      '流年裡換星座、換宮的日期：每天取樣、再用二分法找出跨過界線的時刻，以手機的時區顯示。還沒到最準的相位，寫的是進到 2 度內的那幾個月。跟一般星曆比可能差幾分鐘到幾小時，剛好在午夜前後時日期會差一天。',
      '六類：相位依碰到的本命點歸類（金星→感情、天頂→工作、水星→人際、火星→健康，太陽、月亮、上升→自我；金星的相位都算感情，快行星的火星、水星碰到太陽、月亮、上升時依行星本身歸類），宮位依宮歸類（第 5、7 宮→感情，第 10 宮→工作，第 2、8 宮→財務，第 3、11 宮→人際，第 6 宮→健康，第 1、4、9、12 宮→自我）。感情每個月另寫金星在第幾宮（沒有宮位時看金星星座的元素）和金星逆行。流月只列有變化的類別，感情每個月都寫。',
      '未來十年行運：木星、土星、天王星、海王星、冥王星，每兩天取樣、再用二分法找出換星座、換宮（含逆行退回）和相位精準的時刻。相位看本命點：木星看合、對沖；土星看合、四分、對沖；天王星、海王星、冥王星多看三分。另外列人生週期：木星回歸，土星回歸、四分和對沖自己，天王星四分和對沖自己，海王星、冥王星四分自己。同一組相位一年半內連續精準的幾次算同一組。不加減分數。',
    ],
  };
}

// ---------- 紫微 ----------

/** 紫微流運四化：同一宮的四化合成一句，避免同一個主題講兩三次 */
export function zwHuaParas(hs, layer, t, palaceName, areaOf, prefix = '') {
  return zwHuaItems(hs, layer, t, palaceName, areaOf, prefix).map((x) => x.text);
}
/** 四化的句子，連同落在哪一宮（同一宮的併成一句） */
export function zwHuaItems(hs, layer, t, palaceName, areaOf, prefix = '') {
  const order = [];
  const by = new Map();
  for (const x of hs) { if (!by.has(x.idx)) { by.set(x.idx, []); order.push(x.idx); } by.get(x.idx).push(x); }
  const out = [];
  for (const idx of order) {
    const xs = by.get(idx), name = palaceName(idx);
    const palace = name.endsWith('宮') ? name : name + '宮';
    if (xs.length === 1) { const x = xs[0]; out.push({ idx, text: `${prefix}${x.star}化${x.hua}，落在你的${palace}：${t.hua[layer][x.hua][name]}` }); continue; }
    const key = xs.map((x) => x.hua).join('');
    const mix = t.huaMix[key] || (key.includes('忌') ? t.huaMix['多忌'] : t.huaMix['祿權科']);
    const main = xs.find((x) => x.hua === '忌') || xs.find((x) => x.hua === '祿') || xs[0];
    out.push({ idx, text: t.huaMixLine.replace('{labels}', xs.map((x) => `${prefix}${x.star}化${x.hua}`).join('、')).replace('{palace}', palace).replace('{area}', areaOf(name)).replace('{mix}', mix) + t.hua[layer][main.hua][name] });
  }
  return out;
}

async function makeZiwei() {
  const [lib, t, nt, b, ZS, SCA, ZC] = await Promise.all([Z.loadLunar(), texts('ziwei-texts'), texts('natal-ziwei'), birth(), texts('ziwei-scenes'), texts('astro-scenes'), texts('ziwei-core')]);
  const SCQ = SCA.quiet || {};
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
  /** 月份列表用的白話：哪一塊比較順、哪一塊要留意 */
  const plainOf = (hs) => { const a = t.short[pname(g(hs, '祿').idx)], b = t.short[pname(g(hs, '忌').idx)]; return a === b ? `${a}：有得有失` : `順：${a}・留意：${b}`; };
  const wrap = (m) => {
    const h = chart ? at(m.start) : null;
    const hua = h ? huaAt(h.monthly.gan) : null;
    const leapNote = m.fromLeap ? `從閏${Z.MONTH_NAME[m.fromLeap]}十六起` : m.leapPart ? `含閏${mName(m)}前半` : '';
    return {
      id: 'ziwei:' + ymd(m.start), start: m.start, end: m.end, title: `農曆${mName(m)}`, short: mName(m),
      range: `${md(m.start)}–${md(lastDay(m.end))}`, sub: `${m.yearGz}年・${md(m.start)}–${md(lastDay(m.end))}${leapNote ? `（${leapNote}）` : ''}`,
      raw: m, h, hua, badge: hua ? badgeOf(hua) : '', plain: hua ? plainOf(hua) : '',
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
  const chongLine = (x) => { const o = Z.opposite(x.idx); return t.deep.chongFmt.replace('{a}', bare(x.idx)).replace('{b}', bare(o)).replace('{what}', t.deep.chongWhat[pname(o)].replace('{src}', pname(x.idx) === '子女' ? '感情和兩人的共同計畫' : area(pname(x.idx)))); };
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
  // ---- 六類 ----
  const C = t.cat;
  const nIdx = (name) => chart.palaces.findIndex((p) => p.name === name);
  const flowOf = (base, name) => (base + nIdx(name) - chart.soul + 12) % 12;
  const catOf = (i) => C.palCat[pname(i)];
  const andJoin = (a) => (a.length > 1 ? `${a.slice(0, -1).join('、')}和${a[a.length - 1]}` : a[0] || '');
  const starsPart = (idx) => { const p = chart.palaces[idx]; const ms = [...Z.majorsOf(p).map((x) => x.name), ...p.stars.filter((x) => Z.GOOD.includes(x.name) || Z.BAD.includes(x.name)).map((x) => x.name)]; return ms.length ? `，宮裡有${andJoin(ms)}` : ''; };
  const shaOf = (idx) => chart.palaces[idx].stars.filter((x) => Z.BAD.includes(x.name)).map((x) => x.name);
  /** 一層（大限、流年、流月）的六類。base 是這一層命宮的位置，hs 是這一層的四化 */
  const D = t.deep, HT = { 祿: 1, 科: 1, 權: 0, 忌: -1 };
  function zwCats({ layer, when, base, hs, combos = [], tag = (x) => x, flowLines = true, all = true }) {
    const bag = catBag();
    const PRI = { 忌: 0, 祿: 1, 權: 2, 科: 3 };
    const loveIdx = [nIdx('夫妻'), nIdx('子女')];
    // 感情：這一層的夫妻宮落在本命哪一宮
    const Y = flowOf(base, '夫妻');
    const L = C.love;
    const sp = tag(starsPart(Y));
    const fill = (x) => x.replaceAll('{when}', when).replaceAll('{layer}', layer);
    bag.add('感情', Y === nIdx('夫妻') ? fill(L.same).replace('{stars}', sp) : fill(L.line).replace('{Y}', bare(Y)).replace('{stars}', sp).replace('{theme}', L.theme[pname(Y)].t));
    const inY = hs.filter((x) => x.idx === Y).sort((a, b) => PRI[a.hua] - PRI[b.hua]);
    if (inY.length && !loveIdx.includes(Y)) bag.add('感情', L.alsoHua.replace('{huaList}', inY.map((x) => `${layer}${x.star}化${x.hua}`).join('、')).replace('{huaText}', L.hua[inY[0].hua]), HT[inY[0].hua]);
    for (const st of Z.majorsOf(chart.palaces[Y])) if (st.name === '貪狼' || st.name === '廉貞') bag.add('感情', L.peach.replace('{star}', st.name), 1);
    const inLove = hs.filter((x) => loveIdx.includes(x.idx)).sort((a, b) => PRI[a.hua] - PRI[b.hua]);
    if (inLove.length) bag.love(L.tail[inLove[0].hua].s, L.tail[inLove[0].hua].p, 1);
    if (inY.length) bag.love(L.tail[inY[0].hua].s, L.tail[inY[0].hua].p, 2);
    bag.love(L.theme[pname(Y)].s, L.theme[pname(Y)].p, 5);
    // 四化依落在哪一宮分類
    const lk = layer === '流月' ? 'monthly' : layer === '大限' ? 'decadal' : 'yearly';
    for (const x of zwHuaItems(hs, lk, t, pname, area, layer === '大限' ? '大限' : '')) {
      let tx = x.text;
      // 子女宮歸在感情：用感情的說法，不寫孩子、晚輩
      if (pname(x.idx) === '子女') for (const k of ['忌', '祿', '權', '科']) { const o = t.hua[lk][k]['子女']; if (tx.endsWith(o)) { tx = tx.slice(0, -o.length) + D.ziLove[k].replace('{w}', when); break; } }
      bag.add(catOf(x.idx), tag(tx), /化忌/.test(x.text) ? -1 : /化祿|化科/.test(x.text) ? 1 : 0);
    }
    const ji = g(hs, '忌'), o = Z.opposite(ji.idx);
    if (loveIdx.includes(o)) bag.love(L.tail['忌'].s, L.tail['忌'].p, 2);
    if (pname(o) === '福德') bag.add('健康', tag(C.chongFu.replace('{a}', bare(ji.idx)).replace('{area}', area(pname(ji.idx)))), -1);
    else bag.add(catOf(o), tag(`${layer}${chongLine(ji)}`), -1);
    for (const c of combos) bag.add(catOf(c.idx), tag(c.text), c.tone || 0);
    if (flowLines) for (const [cat, name] of [['工作', '官祿'], ['財務', '財帛'], ['人際', '交友'], ['健康', '疾厄']]) {
      const F = C.flow[cat], Yk = flowOf(base, name);
      const sh = shaOf(Yk);
      bag.add(cat, (Yk === nIdx(name) ? fill(F.same) : fill(F.line).replace('{Y}', bare(Yk)).replace('{area}', area(pname(Yk)))).replace('{stars}', tag(starsPart(Yk))) + F.do[pname(Yk)] + (sh.length ? D.shaLine.replace('{list}', andJoin(sh.map((x) => D.sha[x]))).replace('{adv}', D.shaAdv[cat]) : ''));
    }
    const by = Object.fromEntries(CATS.map((c) => [c, flowLines || c === '感情' ? C.by[c].replace('流{L}', layer) : C.by[c].replace(/，流\{L\}.*$/, '')]));
    return bag.out(by, (c) => C.flat[c].replace('{when}', when), { all, monthFlat: C.monthFlat });
  }
  /** 順、責任、留意三組 */
  const sumParts = (hs, focus) => {
    const ji = g(hs, '忌');
    // 同一宮的吉化併在一起；跟化忌同宮的吉化併進化忌那一組
    const groups = new Map();
    for (const x of hs) { const k = x.hua === '忌' || x.idx !== ji.idx ? x.idx : ji.idx; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    const good = [], duty = [];
    let head = '';
    for (const [idx, xs] of groups) {
      const kind = idx === ji.idx ? 'ji' : xs.every((x) => x.hua === '權') ? 'duty' : 'good';
      if (idx === focus) { head = { ji: '這一塊本身也是要留意的地方', duty: '這一塊本身也要扛起責任', good: '這一塊本身也比較順' }[kind]; continue; }
      if (kind === 'ji') continue;
      (kind === 'duty' ? duty : good).push(`「${area(pname(idx))}」`);
    }
    const focusKind = groups.has(focus) ? (focus === ji.idx ? 'ji' : groups.get(focus).every((x) => x.hua === '權') ? 'duty' : 'good') : '';
    const rest = (good.length ? `比較順的${focusKind === 'good' ? '還有' : '是'}${good.join('和')}；` : '') + (duty.length ? `要扛起責任的${focusKind === 'duty' ? '還有' : '是'}${duty.join('和')}；` : '') + (focusKind === 'ji' ? '' : `要留意的是「${area(pname(ji.idx))}」。`);
    return { head: head ? `，${head}` : '', rest: rest.replace(/；$/, '。'), basis: hs.map((x) => `${x.star}化${x.hua}在${pn(pname(x.idx))}`).join('、') };
  };


  /** 紫微六類加長：結論在前、本命背景一句、三方四正、每個月（每一年）的節奏、具體做法 */
  const CAT_PALS = { 感情: ['夫妻', '子女'], 工作: ['官祿', '父母'], 財務: ['財帛', '田宅'], 人際: ['交友', '兄弟'], 健康: ['疾厄'], 自我: ['命宮', '遷移', '福德'] };
  const inCat = (c, idx) => catOf(idx) === c;
  const gistZ = (x) => { const y = x.replace(/^[^：]*：/, ''); const segs = y.split('。')[0].split('，'), keep = segs.filter((z) => !(/化[祿權科忌]|落在/.test(z) || (/宮/.test(z) && /化|落/.test(z)))); const g = (x.includes('：') ? y.split(/[，。；]/)[0] : (keep.length ? keep.join('，') : segs.pop())); return g.replace(/^(今年|這十年|這個月)/, ''); };
  const bgZ = (c) => {
    const nm = D.pal[c], i = nIdx(nm.replace(/宮$/, '') === '命' ? '命宮' : nm.replace(/宮$/, '')), p = chart.palaces[i >= 0 ? i : nIdx(nm)];
    const ms = Z.majorsOf(p), list = (arr) => andJoin(arr.map((x) => `${x.name}${x.bright ? `（${x.bright}）` : ''}`));
    if (ms.length) return D.bg.replace('{a}', AREA_Z[c]).replaceAll('{pal}', nm).replace('{stars}', list(ms));
    const om = Z.majorsOf(chart.palaces[Z.opposite(p.idx ?? chart.palaces.indexOf(p))]);
    return (om.length ? D.bgEmpty.replace('{stars}', list(om)) : D.bgNone).replace('{a}', AREA_Z[c]).replaceAll('{pal}', nm);
  };
  const AREA_Z = { 感情: '感情', 工作: '工作', 財務: '錢的事', 人際: '人際', 健康: '作息和體力', 自我: '自己的狀態' };
  const sfZ = (c, layer, base, hs, first) => {
    const nm = D.pal[c].replace(/宮$/, ''), Yk = nm === '命' ? base : flowOf(base, nm), sf = Z.sanfang(Yk);
    const G = [], Bd = [];
    for (const i of sf) for (const st of chart.palaces[i].stars) { if (Z.GOOD.includes(st.name)) G.push(st.name); if (Z.BAD.includes(st.name)) Bd.push(st.name); }
    const hz = hs.filter((x) => sf.includes(x.idx));
    const parts = [G.length ? `吉星${G.join('、')}` : '', Bd.length ? `煞星${Bd.join('、')}` : '', hz.length ? `${layer}${hz.map((x) => `${x.star}化${x.hua}`).join('、')}` : ''].filter(Boolean);
    const v = G.length + hz.filter((x) => x.hua !== '忌').length - Bd.length - 2 * hz.filter((x) => x.hua === '忌').length;
    const others = sf.slice(1).map((i) => pn(pname(i))).join('、');
    return `${D.sfLabel}：${first ? D.sfExpl : ''}${D.sf.replace('{layer}', layer).replace('{pal}', nm === '命' ? '命宮' : `${nm}宮`).replace('{at}', bare(Yk)).replace('{list}', others).replace('{parts}', parts.length ? D.sfParts.replace('{list}', parts.join('，')) : '').replace('{v}', D.sfV[v >= 2 ? 'good' : v <= -2 ? 'hard' : 'even'])}`;
  };
  /** units：[{ lab: (hua) => 標籤, hs }]；回傳每一類的順、留意清單 */
  const hitInZ = (c, u, k) => { const x = g(u.hs, k); return x && (inCat(c, x.idx) || (k === '忌' && c === '健康' && pname(Z.opposite(x.idx)) === '福德')) ? x : null; };
  const setsZ = (c, units) => ({ P: units.filter((u) => hitInZ(c, u, '祿') && !hitInZ(c, u, '忌')), N: units.filter((u) => hitInZ(c, u, '忌') && !hitInZ(c, u, '祿')), M: units.filter((u) => hitInZ(c, u, '祿') && hitInZ(c, u, '忌')) });
  /** 具體做法：哪幾段推進、哪幾段放慢，這一層落進這一類的四化該怎麼用，這一類的宮裡主星怎麼做 */
  const MAIN_PAL = { 感情: '夫妻', 工作: '官祿', 財務: '財帛', 人際: '交友', 健康: '疾厄', 自我: '命' };
  const todoZ = (c, { layer, base, hs, units, ty, used = new Set() }) => {
    const out = [];
    if (units) {
      const { P, N } = setsZ(c, units), nm = (arr) => arr.slice(0, 4).map((u) => u.name).join('、'), T = D.todoT[c];
      const ps = [P.length ? T.p.replace('{p}', nm(P)) : '', N.length ? T.n.replace('{n}', nm(N)) : ''].filter(Boolean);
      if (ps.length) out.push(ps.join('；') + '。');
    }
    const PRI = { 忌: 0, 祿: 1, 權: 2, 科: 3 };
    for (const x of hs.filter((y) => inCat(c, y.idx)).sort((a, b) => PRI[a.hua] - PRI[b.hua]).slice(0, 2)) out.push(D.todoHuaLine.replace('{star}', x.star).replace('{hua}', x.hua).replace('{pal}', pn(pname(x.idx))).replace('{act}', D.todoHua[x.hua][pname(x.idx)]));
    const ji = g(hs, '忌'), o = Z.opposite(ji.idx);
    if (inCat(c, o) && !inCat(c, ji.idx)) out.push(D.todoChongLine.replace('{layer}', layer).replace('{pal}', pn(pname(o))).replace('{act}', D.todoHua['忌'][pname(o)]));
    if (c !== '健康') {
      const nm = MAIN_PAL[c], Yk = nm === '命' ? base : flowOf(base, nm), own = Z.majorsOf(chart.palaces[Yk]), SD = c === '感情' ? D.starLove : D.starDo;
      const ms = (own.length ? own : Z.majorsOf(chart.palaces[Z.opposite(Yk)])).slice(0, 2).filter((x) => !used.has(SD[x.name]));
      for (const x of ms) used.add(SD[x.name]);
      if (ms.length) out.push((own.length ? D.todoStarLine : D.todoStarEmpty).replace('{layer}', layer).replace('{pal}', nm === '命' ? '命宮' : `${nm}宮`).replace('{stars}', andJoin(ms.map((x) => x.name))).replace('{act}', ms.map((x) => SD[x.name]).join('；')));
    }
    return out.length ? out.join('') : D.todo[c][ty];
  };
  const rhythmZ = (c, units, yr) => {
    const hitIn = (u, k) => hitInZ(c, u, k);
    const { P, N, M } = setsZ(c, units);
    const L = (arr, k) => arr.slice(0, 4).map((u) => { const x = hitIn(u, k); return u.lab(x, k, !inCat(c, x.idx)); }).join('、');
    const T = yr ? [D.rhythmY, D.rhythmYP, D.rhythmYN, D.rhythmYFlat] : [D.rhythm, D.rhythmP, D.rhythmN, D.rhythmFlat];
    const r = P.length && N.length ? T[0] : P.length ? T[1] : N.length ? T[2] : M.length ? '' : T[3];
    const mx = M.length ? D.rhythmMix.replace('{ms}', M.map((u) => u.name).join('、')).replace('{a}', AREA_Z[c]) : '';
    return (r ? r.replace('{a}', AREA_Z[c]).replace('{p}', L(P, '祿')).replace('{n}', L(N, '忌')) : '') + mx;
  };
  function deepZ(cats, { layer, when, base, hs, units = null, yr = false }) {
    let first = true, firstR = true;
    const used = new Set();
    for (const c of cats) {
      const items = c._t || []; delete c._t;
      const pos = items.filter((x) => x.tone > 0), neg = items.filter((x) => x.tone < 0);
      const ty = pos.length && neg.length ? 'both' : pos.length ? 'pos' : neg.length ? 'neg' : 'mid';
      const duty = ty === 'mid' ? items.find((x) => /化權/.test(x.x) && x.x.includes('：')) : null;
      const dropA = (x) => (ty === 'both' ? x : x.replace(new RegExp(`^(${c.key}|${AREA_Z[c.key]})(上|方面)?(?=容易|會|比較|有)`), ''));
      const head = D.sum[duty ? 'duty' : ty === 'mid' && units ? 'midU' : ty].replace('{w}', when).replace('{a}', AREA_Z[c.key]).replace('{g}', pos[0] ? dropA(gistZ(pos[0].x)) : duty ? dropA(gistZ(duty.x)) : '').replace('{n}', neg[0] ? dropA(gistZ(neg[0].x)) : '');
      const gs = [pos[0] && gistZ(pos[0].x), neg[0] && gistZ(neg[0].x), duty && gistZ(duty.x)].filter((x) => x && x.length >= 4);
      const cut = (tx) => gs.reduce((a, gg) => a.replace(`：${when}${gg}，`, '：').replace(`：${gg}，`, '：').replace(`，${gg}。`, '。'), tx);
      const body = (c.flat ? [] : c.paras.map((x) => (typeof x === 'string' ? cut(x) : x)));
      const sf = layer === '大限' && c.key === '自我' ? '' : sfZ(c.key, layer, base, hs, first);
      if (sf) first = false;
      const rh = units ? rhythmZ(c.key, units, yr) : '';
      c.paras = [head, `${D.bgLabel}：${bgZ(c.key)}`, ...body, ...(sf ? [sf] : []), ...(rh ? [`${yr ? D.rhythmYLabel : D.rhythmLabel}：${rh}${firstR ? D.rhythmExpl : ''}`] : []), `${D.todoLabel}：${todoZ(c.key, { layer, base, hs, units, ty, used })}`];
      if (rh) firstR = false;
      c.flat = false;
    }
    return cats;
  }
  // ---- 白話段落（新寫法）：四化、宮位這些術語和原本的段落收進「時間與依據」 ----
  const ZA = { 感情: '感情', 工作: '工作', 財務: '錢', 人際: '人際', 健康: '作息和體力', 自我: '自己' };
  const ZB = (c) => ({ 財務: '錢的事', 自我: '自己的狀態' }[c] || ZA[c]);
  const ZTERM = /化[祿權科忌]|四化|[命兄夫子財疾遷交官田福父][宮帛厄移友祿宅德母]宮?|宮|大限|流年|流月|本命|三方四正|紫微|天機|太陽|武曲|天同|廉貞|天府|太陰|貪狼|巨門|天相|天梁|七殺|破軍|左輔|右弼|文昌|文曲|擎羊|陀羅|火星|鈴星|地空|地劫/;
  const ZPA = { 田宅: '家裡的事', 子女: '兩個人的相處', 父母: '長輩和上司', 兄弟: '家人和熟人', 遷移: '對外的事', 福德: '心情' };
  const huaSg = (c, k) => (k === '忌' ? -1 : k === '權' ? (c === '感情' || c === '健康' ? -1 : 1) : 1);
  const zKey = (x) => (x.hua === '祿' || x.hua === '忌' ? `${pname(x.idx)}|${x.hua}` : `${catOf(x.idx)}|${x.hua}`);
  const zCat = (idx) => catOf(idx);
  const zwFacts = (hs, boost = new Map()) => {
    const out = [];
    for (const x of hs) { const c = zCat(x.idx), card = zsCard(x, ZS[zKey(x)]); if (card) out.push({ c, area: x.hua === '祿' || x.hua === '忌' ? ZPA[pname(x.idx)] : undefined, key: zKey(x), card, w: (x.hua === '忌' || x.hua === '祿' ? 2 : x.hua === '權' ? 1.2 : 1) + (boost.get(`${x.idx}|${x.hua}`) || 0), win: '', sg: huaSg(c, x.hua) }); }
    const ji = g(hs, '忌'), o = Z.opposite(ji.idx), card = ZS[`${pname(o)}|沖`];
    const oc = pname(o) === '福德' ? '健康' : zCat(o), jh = ZS.starHua[`${ji.star}|忌`]; if (card && oc !== zCat(ji.idx)) out.push({ c: oc, key: `${pname(o)}|沖`, card: { ...card, diff: jh ? `${ZS.psub[pname(ji.idx)] || ''}${jh.how}` : '' }, w: 1.0, win: '', sg: -1 });
    const seen = new Map();
    for (const f of out) { const k = f.c + f.key, q = seen.get(k); if (!q || q.w < f.w) seen.set(k, f); }
    return [...seen.values()];
  };
  /** 星＋四化：同一宮換一顆星，說法就不同；宮位決定是哪一塊，星決定會發生什麼 */
  const CSUB = { 感情: '在感情裡，', 工作: '在工作上，', 財務: '在錢的事上，', 人際: '在人際往來上，', 健康: '在身體和作息上，', 自我: '在你自己身上，' };
  const shOf = (star, hua, c) => { const k = `${star}|${hua}`, v = c === '財務' ? ZS.starHuaM[k] : c === '健康' || c === '自我' ? ZS.starHuaB[k] : null, g0 = ZS.starHua[k]; return g0 && v ? { ...g0, ...v, alt: true } : g0; };
  const psubOf = (c, idx) => (inCat(c, idx) ? ZS.psub[pname(idx)] : CSUB[c]) || '';
  const zsCard = (x, base) => {
    const cc = pname(x.idx) === '福德' ? '健康' : catOf(x.idx), sh = shOf(x.star, x.hua, cc); if (!base) return base; if (!sh) return { ...base, pal: x.idx };
    const ps = ZS.psub[pname(x.idx)] || '';
    const pk = x.hua === '祿' || x.hua === '忌';
    const l0 = pk ? `${sh.how}。` : `${ps}${sh.how}。`, l1 = base.lk[0];
    const bg0 = new Set([...sh.how].slice(0, -1).map((ch, i) => ch + sh.how[i + 1])), dup = l1 && [...bg0].filter((z) => l1.includes(z)).length / Math.max(1, bg0.size) >= 0.6;
    return { tm: base.tm, th: `${ps}${sh.how}`, lk: dup ? [l0] : [l1, l0], lkOrd: true, diff: `${ps}${sh.how}`, sg: sh.alt ? base.sg : sh.sg, dd: sh.alt ? [`${sh.ds}。`, ...base.dd.filter((q) => { const bg = new Set([...sh.ds].slice(0, -1).map((ch, i) => ch + sh.ds[i + 1])); return [...bg].filter((z) => q.includes(z)).length / Math.max(1, bg.size) < 0.4; }).slice(0, 1)] : [sh.dd, base.dd[0]], tn: `${ps}${sh.how}，${sh.ds}`, star: x.star, hua: x.hua, pal: x.idx };
  };
  /** 時間點：只挑跟這一類今年的主題有關的月份（或年份）：落在這一層這一類的宮位、同一顆星再被引動、落在主題的宮位 */
  const zwEvs = (c, units, Yk, th) => {
    const out = [];
    for (const u of units) {
      const xs = ['祿', '忌'].map((k) => g(u.hs, k)).filter((x) => x.idx === Yk || inCat(c, x.idx) || (x.hua === '忌' && c === '健康' && pname(Z.opposite(x.idx)) === '福德'));
      if (xs.length !== 1) continue;
      const x = xs[0], onY = x.idx === Yk, res = th?.card.star === x.star && inCat(c, x.idx), onTh = th?.card.pal === x.idx;
      if (!onY && !res && !onTh) continue;
      const sh = shOf(x.star, x.hua, c); if (!sh) continue;
      out.push({ key: `${pname(x.idx)}|${x.hua}`, label: u.label, t: res && onTh && th.card.hua === x.hua ? `前面說的情況會更明顯，${sh.ds}` : `${onTh ? '' : psubOf(c, x.idx)}${sh.how}，${sh.ds}`, sg: x.hua === '祿' ? 1 : -1, ord: u.ord, r: [u.ord, u.ord], w: (onY ? 1 : 0) + (res ? 1.5 : 0) + (onTh ? 1 : 0) - u.ord / 1e15 });
    }
    out.sort((p, q) => q.w - p.w);
    const pickE = out.slice(0, 1); const sec = out.find((e) => pickE[0] && e.sg !== pickE[0].sg && e.t !== pickE[0].t); if (sec) pickE.push(sec);
    return pickE;
  };
  /** 三方四正的助力和阻力，寫成白話 */
  /** 煞星句依類別換說法；空字串表示這一類不寫 */
  const SHC = { 感情: { 擎羊: '吵起來容易硬碰硬', 陀羅: '心結容易拖著不解', 鈴星: '不開心容易悶著', 地空: '期待容易落空', 地劫: '' }, 人際: { 地空: '幫了忙容易白費', 地劫: '容易因為人情花錢' }, 自我: { 地空: '想法容易落空', 地劫: '計畫容易被打亂' }, 工作: { 地劫: '容易有突發的狀況打亂進度' } };
  const sfTone = (Yk, hs, c, natal = false) => {
    const sf = Z.sanfang(Yk), G = new Set(), B = new Set(); let v = 0;
    for (const i of sf) for (const st of chart.palaces[i].stars) { if (Z.GOOD.includes(st.name)) { v++; G.add(st.name); } if (Z.BAD.includes(st.name)) { v--; B.add(st.name); } }
    for (const x of hs) if (sf.includes(x.idx)) v += x.hua === '忌' ? -2 : 1;
    const GW = { 左輔: '有人願意出手幫忙', 右弼: '有人願意出手幫忙', 天魁: '容易遇到肯提拔你的人', 天鉞: '容易遇到肯提拔你的人', 文昌: '表達和文書比較順', 文曲: '表達和文書比較順', 祿存: '手上比較有餘裕' };
    const BW = { 擎羊: '容易跟人硬碰硬', 陀羅: '事情容易拖著', 火星: '脾氣容易一下子上來', 鈴星: '壓力容易悶著', 地空: '容易白忙一場', 地劫: '容易有意外的開銷' };
    if (c === '感情') { Object.assign(GW, { 左輔: '朋友和家人願意幫你們', 右弼: '朋友和家人願意幫你們', 天魁: '', 天鉞: '', 文昌: '心意比較說得清楚', 文曲: '心意比較說得清楚', 祿存: '相處比較有餘裕' }); Object.assign(BW, { 擎羊: '吵起來容易硬碰硬', 陀羅: '心結容易拖著不解', 鈴星: '不開心容易悶著', 地空: '期待容易落空', 地劫: '' }); }
    if (c === '人際') { Object.assign(GW, { 左輔: '朋友和同事願意幫忙', 右弼: '朋友和同事願意幫忙', 天魁: '容易遇到肯照顧你的前輩', 天鉞: '容易遇到肯照顧你的前輩', 文昌: '話比較說得清楚，誤會少', 文曲: '話比較說得清楚，誤會少', 祿存: '' }); Object.assign(BW, { 陀羅: '人際的事容易拖著', 鈴星: '不滿容易悶著', 地空: '幫了忙容易白費', 地劫: '容易因為人情花錢' }); }
    if (c === '自我') { Object.assign(GW, { 左輔: '身邊有人支持你', 右弼: '身邊有人支持你', 文昌: '想法比較清楚', 文曲: '想法比較清楚', 祿存: '心裡比較有餘裕' }); Object.assign(BW, { 陀羅: '想做的事容易拖著', 鈴星: '心事容易悶著', 地空: '想法容易落空', 地劫: '計畫容易被打亂' }); }
    if (c === '財務') { Object.assign(GW, { 左輔: '有人幫你分擔', 右弼: '有人幫你分擔', 天魁: '容易遇到願意給機會的人', 天鉞: '容易遇到願意給機會的人', 文昌: '合約和帳目比較順', 文曲: '合約和帳目比較順' }); Object.assign(BW, { 擎羊: '談錢容易硬碰硬', 陀羅: '錢容易卡著進不來', 火星: '容易衝動花錢', 鈴星: '為錢的事悶著煩' }); }
    if (c === '健康') { Object.assign(GW, { 左輔: '身邊有人提醒你休息', 右弼: '身邊有人提醒你休息', 天魁: '有懂的人給你建議', 天鉞: '有懂的人給你建議', 文昌: '心情比較放得開', 文曲: '心情比較放得開', 祿存: '比較有餘裕休息' }); Object.assign(BW, { 擎羊: '容易衝過頭', 陀羅: '累了容易拖著不休息', 火星: '容易急躁', 地空: '排好的作息常做不到', 地劫: '休息時間容易被突發的事佔掉' }); }
    const ws = (set, W) => [...new Set([...set].map((x) => W[x]).filter(Boolean))].slice(0, 2).join('，');
    if (v >= 2 && ws(G, GW)) return natal ? `你在這方面常有助力，${ws(G, GW)}。` : `整體來說助力比較多：${ws(G, GW)}。`;
    if (v <= -3 && ws(B, BW)) return natal ? `不過這方面也容易被拖累：${ws(B, BW)}，這些地方要多留意。` : `整體來說阻力比較多：${ws(B, BW)}，這些地方多留意。`;
    return '';
  };
  const zwCard = (c, Y, base, used = new Set(), hs = null) => {
    const nm = MAIN_PAL[c], yk = nm === '命' ? base : flowOf(base, nm), cc = ZS[`ctx|${c}|${pname(yk)}`];
    if (!cc) return null;
    const own = Z.majorsOf(chart.palaces[yk]), ms = (own.length ? own : Z.majorsOf(chart.palaces[Z.opposite(yk)])).slice(0, 2);
    const SD = c === '感情' ? D.starLove : D.starDo, sd = [...new Set(ms.map((x) => SD[x.name]).filter(Boolean))].filter((x) => !used.has(x)); sd.forEach((x) => used.add(x));
    const SHA = { 擎羊: '衝勁太強，容易跟人硬碰硬', 陀羅: '事情容易拖著、卡住', 火星: '脾氣容易一下子上來', 鈴星: '壓力容易悶在心裡，表面沒事卻睡不好', 地空: '計畫想得多，真正做到的少，容易白忙一場', 地劫: '容易有意外的開銷' }, SHB = { 擎羊: '運動或做事容易衝過頭', 陀羅: '累了容易拖著不休息', 火星: '脾氣和身體都容易急躁', 鈴星: '壓力容易悶在心裡，表面沒事卻睡不好', 地空: '排好的作息常做不到', 地劫: '休息時間容易被突發的事佔掉' }, sha = shaOf(yk).map((x) => (c === '健康' ? SHB : { ...SHA, ...SHC[c] })[x]).filter(Boolean);
    const good0 = t.advice['祿'][pname(yk)], good = used.has(good0) ? '' : (used.add(good0), good0), W = Y === '這十年' || Y === '這個月' ? Y : '這一年';
    const yw = (x) => (x || '').replaceAll('今年', Y);
    const tone = c === '財務' || c === '健康' ? '' : ms.map((x) => ZS.tone[x.name]).find(Boolean), sf0 = hs && !(sha.length && /阻力/.test(sfTone(yk, hs, c))) ? sfTone(yk, hs, c) : '', sft = used.has(sf0) ? '' : (used.add(sf0), sf0);
    return { tm: yw(cc.tm), th: yw(cc.lk).replace(/。$/, ''), lk: [yw(cc.lk) + (sha.length ? `${W}也要留意：${sha.join('；')}。` : '') + sft], bgs: [...ms, ...Z.majorsOf(chart.palaces[nIdx(nm === '命' ? '命宮' : nm)])].map((m) => (c === '財務' || c === '健康' ? ZS.natTone[c][m.name] : ZS.natTone.g[m.name])).filter(Boolean).map((t) => [t, c === '財務' || c === '健康' ? `${W}你${t}。` : `${W}${CSUB[c]}你會比較${t}。`]), ex: (sha.length ? `${W}也要留意：${sha.join('；')}。` : '') + sft, sg: cc.sg,
      dd: [yw(cc.dd) || '照平常的步調安排就好。'], tn: '' };
  };
  const zwCtx = (c, Y, base) => {
    if (c === '感情') { const yi = flowOf(base, '夫妻'); return yi === nIdx('夫妻') ? '' : `${Y}${C.love.theme[pname(yi)].t}`; }
    const nm = { 工作: '官祿', 財務: '財帛', 人際: '交友', 健康: '疾厄' }[c]; if (!nm) return '';
    const yk = flowOf(base, nm); if (yk === nIdx(nm)) return '';
    return `${Y}${ZB(c)}的重心跟「${area(pname(yk))}」有關：${C.flow[c].do[pname(yk)]}`;
  };
  const zwTheme = (fs) => { const srt = [...fs].sort((p, q) => q.w - p.w), nT = srt.find((f) => f.sg < 0); return nT && srt[0] && nT.w >= 0.55 * srt[0].w ? nT : srt[0]; };
  const zwAlt = (fs, nat, c, Y, base, hs) => { const rest = fs.filter((f) => f.card.tm !== nat); if (rest.length) return zwTheme(rest.map((f) => ({ ...f, w: f.w + 2 }))).card.tm; const cd = zwCard(c, Y, base, new Set(), hs); return cd && cd.tm !== nat ? cd.tm : nat; };
  /** 某一年某一類實際寫出來的課題：跟前一年的自然課題相同時，改用替代的課題 */
  const zwShown = (c, Y, y0, y1) => { const nat = (o) => { const fs = o.facts.filter((f) => f.c === c); return zwTheme(fs)?.card.tm || zwCard(c, Y, o.base, new Set(), o.hs)?.tm; };
    const n1 = nat(y1), n0 = y0 ? nat(y0) : null; return n1 && n0 === n1 ? zwAlt(y1.facts.filter((f) => f.c === c), n1, c, Y, y1.base, y1.hs) : n1; };
  const zwRewrite = (cats, { Y, base, facts, units = null, seed = 0, hs = null, dec = null, prev = null }) => {
    const page = { i: 0, seed: seed % 4, tpl: new Set(), used: new Set() };
    if (!facts.some((f) => f.key === '感情|peach') && Z.majorsOf(chart.palaces[flowOf(base, '夫妻')]).some((x) => x.name === '貪狼' || x.name === '廉貞')) facts.push({ c: '感情', key: '感情|peach', card: ZS['感情|peach'], w: 0.8, win: '', sg: 1 });
    for (const c of cats) {
      const old = (c.paras || []).filter((x) => typeof x === 'string' && x.trim());
      let fs = facts.filter((f) => f.c === c.key);
      // 相鄰兩年同一類不寫同一個課題：去年的課題今年又排第一時，換下一個
      const pF = prev ? prev.facts.filter((f) => f.c === c.key) : [], pC = prev && zwCard(c.key, Y, prev.base, new Set(), prev.hs), pT = prev && zwShown(c.key, Y, prev.prev, prev), t0 = zwTheme(fs);
      if (pT && t0 && t0.card.tm === pT) { const rest = fs.filter((f) => f.card.tm !== pT); const cd0 = !rest.length && zwCard(c.key, Y, base, new Set(), hs); fs = rest.length ? [...rest.map((f) => ({ ...f, w: f.w + 2 })), ...fs.filter((f) => f.card.tm === pT).map((f) => ({ ...f, w: 0.3 }))] : cd0 && cd0.tm !== pT ? [{ c: c.key, key: `ctx|${c.key}`, card: { ...cd0, lk: [cd0.lk[0].replace(cd0.ex, '')] }, w: 3, sg: 0, win: '' }, ...fs.map((f) => ({ ...f, w: 0.3 }))]
        : fs.map((f) => (f === t0 ? { ...f, card: { ...f.card, open: '{a}方面，{Y}跟前一年一樣要{tm}，' + (f.card.diff ? '不過起因不同：' : ''), lk: f.card.diff ? [`${f.card.diff}。`] : f.card.lk.slice(0, 1) } } : f)); }
      if (prev) { const pl = new Set([...pF.flatMap((f) => f.card.lk || []), ...(pC ? [pC.lk[0].replace(pC.ex, '')] : [])].flatMap((q) => q.split(/(?<=。)/))); fs = fs.map((f) => { const lk = (f.card.lk || []).filter((q, i) => (f.card.lkOrd && i === 0) || !q.split(/(?<=。)/).some((z) => pl.has(z))); return lk.length && lk.length < f.card.lk.length ? { ...f, card: { ...f.card, lk } } : f; }); }
      const thF = zwTheme(fs), thK = thF?.key;
      const nm = MAIN_PAL[c.key], Yk = nm === '命' ? base : flowOf(base, nm);
      const evs = units ? zwEvs(c.key, units, Yk, thF).filter((e) => e.key === thK || !fs.some((f) => f.key === e.key)) : [];
      const evs2 = evs.map((e) => (e.key === thK ? { ...e, peak: true } : e));
      const cd = zwCard(c.key, Y, base, page.used, hs);
      // 這一層這一類的宮位每一層都會換，主星、煞星、三方四正都在這張卡裡
      const decTie0 = thF && dec?.some((x) => x.idx === thF.card.pal && x.star === thF.card.star && x.hua === thF.card.hua) ? (thF.sg < 0 ? '這也是這十年一直要面對的課題，這一年特別明顯。' : '這也是這十年比較順的地方，這一年特別順。') : '', decTie = page.used.has(decTie0) ? '' : (page.used.add(decTie0), decTie0);
      let ps;
      if (fs.length) ps = proseGen(ZA[c.key], Y, fs, evs2, page, { ctx: decTie + (cd ? cd.ex : '') });
      else if (cd) {
        const bg = (cd.bgs || []).find(([t]) => !evs2.some((e) => e.t.includes(t)))?.[1] || '', body = cd.lk[0].replace(cd.ex, '') + bg + cd.ex, cont = pT && cd.tm === pT;
        const card = cont ? { ...cd, open: '{a}方面，{Y}跟前一年一樣要{tm}。', lk: [body.split(/(?<=。)/).filter((z, i) => i > 0 && !pC?.lk[0].includes(z)).join('') || body] } : { ...cd, lk: [body] };
        ps = proseGen(ZA[c.key], Y, [{ c: c.key, card, w: 0.5, sg: 0, win: '' }], evs2, page);
      } else ps = [(SCQ[c.key] || '{W}這一塊沒有特別的事，照平常的步調就好。').replace('{W}', Y)];
      c.paras = ps.map(spG);
      c.basis = [{ when: '依據', lines: dedupBasis(old.map((x) => x.replace(/\u0001.+?\u0001/g, '')), ps.join('')) }];
      c.n = old.length;
      c.flat = false;
    }
  };
  const zwBox = (cats, facts, W, base, best, worst) => {
    const g0 = boxGen(facts, null, '', cats.flatMap((c) => c.paras || []).join(''), ZB, best, worst, { sign: true });
    return { s1: spG(`${W}最花心思的是${pname(base) === '子女' ? '感情和兩個人的相處' : area(pname(base))}，${g0.s1.replace(/^，/, '')}`), more: g0.more };
  };
  /** 流年重點裡跟大限有關的部分：白話一句，術語放依據 */
  const decLine = (h) => {
    if (!h.decadal) return { text: '', basis: '' };
    if (h.decadal.childhood) return { text: '', basis: t.childhood.replace('{ju}', chart.ju).replace(/。$/, '') };
    const dj = g(huaAt(h.decadal.gan), '忌');
    const same = dj.idx === g(huaAt(h.yearly.gan), '忌').idx;
    return { text: same ? `「${area(pname(dj.idx))}」也是你這十年要多留意的地方。` : `這十年要多留意的是「${area(pname(dj.idx))}」。`,
      basis: `${h.decadal.from}–${h.decadal.to} 歲的大限命宮在本命${pn(pname(h.decadal.idx))}，大限化忌在${pn(pname(dj.idx))}` };
  };
  function yearData(ly) {
    const ms = months(ly).map(wrap);
    const h = at(ms[0].start);
    const hs = huaAt(h.yearly.gan);
    const paras = [t.flowPalace.yearly[pname(h.yearly.idx)]];
    const sl = starsLine(h.yearly.idx); if (sl) paras.push(sl);
    const nj = g(huaAt(chart.lunar.yearGan), '忌'), nl = g(huaAt(chart.lunar.yearGan), '祿');
    const yj = g(hs, '忌'), yl = g(hs, '祿');
    const combos = [];
    if (yj.idx === nj.idx) combos.push({ idx: yj.idx, text: fillC(t.combo.yearDoubleJi, yj.idx), tone: -1 });
    if (yl.idx === nj.idx) combos.push({ idx: yl.idx, text: fillC(t.combo.yearLuOnJi, yl.idx), tone: 1 });
    if (yj.idx === nl.idx && yj.idx !== nj.idx) combos.push({ idx: yj.idx, text: fillC(t.combo.yearJiOnLu, yj.idx), tone: -1 });
    if (h.decadal && !h.decadal.childhood) { const dj = g(huaAt(h.decadal.gan), '忌'); if (dj.idx === yj.idx) combos.push({ idx: yj.idx, text: fillC(t.combo.decJi, yj.idx), tone: -1 }); }
    const cats = zwCats({ layer: '流年', when: '今年', base: h.yearly.idx, hs, combos });
    const boostY = new Map(combos.map((c) => [`${c.idx}|${c.tone < 0 ? '忌' : '祿'}`, 1]));
    const units = ms.map((m) => ({ name: mName(m.raw), hs: m.hua, m, lab: (x, k, fu) => (fu ? D.mLabFu : D.mLab).replace('{m}', mName(m.raw)).replace('{d}', md(m.start)).replace('{star}', x.star).replace('{hua}', k).replace('{pal}', pn(pname(x.idx))) }));
    deepZ(cats.cats, { layer: '流年', when: '今年', base: h.yearly.idx, hs, units });
    // 重點框：流月化祿進流年命宮或解開今年化忌；流月化忌又落在今年化忌的宮位
    const kp = units.filter((u) => { const l = g(u.hs, '祿'); return l.idx === yj.idx || l.idx === h.yearly.idx; }).slice(0, 2);
    const kn = units.filter((u) => g(u.hs, '忌').idx === yj.idx).slice(0, 2);
    const kpl = kp.map((u) => { const l = g(u.hs, '祿'); return D.yKeyP.replace('{m}', u.name).replace('{pal}', pn(pname(l.idx))).replace('{why}', l.idx === yj.idx ? D.luOnJi : D.luOnSelf); }).join('、');
    const knl = kn.map((u) => D.yKeyN.replace('{m}', u.name).replace('{pal}', pn(pname(yj.idx)))).join('、');
    const yMore = kp.length && kn.length ? D.yKey.both.replace('{p}', kpl).replace('{n}', knl) : kp.length ? D.yKey.p.replace('{p}', kpl) : kn.length ? D.yKey.n.replace('{n}', knl) : '';
    const sp = sumParts(hs, h.yearly.idx);
    const dl = decLine(h);
    const summary0 = `今年的重心在「${area(pname(h.yearly.idx))}」${sp.head}。${sp.rest}${dl.text}${t.advice['忌'][pname(yj.idx)]}`;
    const basis = [`流年命宮在本命${pn(pname(h.yearly.idx))}`, sp.basis, dl.basis].filter(Boolean).join('；');
    const YW = ly === new Date().getFullYear() ? '今年' : `${ly} 年`;
    const facts = zwFacts(hs, boostY);
    const yInfo = (d) => { const hh = at(d); return { facts: zwFacts(huaAt(hh.yearly.gan)), base: hh.yearly.idx, hs: huaAt(hh.yearly.gan) }; }, prev = { ...yInfo(new Date(+ms[0].start - 300 * 864e5)), prev: yInfo(new Date(+ms[0].start - 650 * 864e5)) };
    const zu = ms.map((m) => ({ hs: m.hua, ord: +m.start, label: `${m.title}（${m.start.getFullYear() !== ly ? `${m.start.getFullYear()}/` : ''}${md(m.start)} 起）` }));
    zwRewrite(cats.cats, { Y: YW, base: h.yearly.idx, facts, units: zu, seed: ly, hs, prev, dec: h.decadal && !h.decadal.childhood ? huaAt(h.decadal.gan) : null });
    const mLabZ = (u, x, k) => { const sh = shOf(x.star, k, catOf(x.idx)), ps = (ZS.psub[pname(x.idx)] || '').replace(/，$/, ''); return `${zu[units.indexOf(u)].label}${sh ? `，${ps}${sh.how}` : ''}`; };
    const allTxt = cats.cats.flatMap((c) => c.paras || []).join(''), saidU = (u) => allTxt.includes(zu[units.indexOf(u)].label);
    const bCand = [...kp, ...units.filter((u) => CATS.some((c) => inCat(c, g(u.hs, '祿').idx)))], wCand = [...kn, ...units.filter((u) => CATS.some((c) => inCat(c, g(u.hs, '忌').idx)))];
    const bU = bCand.find(saidU) || kp[0], wU = wCand.find((u) => saidU(u) && u !== bCand.find(saidU)) || kn[0];
    const zb = zwBox(cats.cats, facts, YW, h.yearly.idx, bU ? mLabZ(bU, g(bU.hs, '祿'), '祿') : '', wU ? mLabZ(wU, g(wU.hs, '忌'), '忌') : '');
    return { ms, h, hs, paras, ...cats, summary: zb.s1, summaryMore: zb.more, summaryFold: [summary0, ...(yMore ? [yMore] : [])], basis };
  }
  const flowView = (idx, label, short, hs, decIdx) => ({ idx, label, short, hua: hs, decIdx });
  /** 本命頁的命宮「平常的樣子」和命盤基本（三方四正、生年四化、身宮、五行局命主身主） */
  const natalCore = () => {
    if (!chart) return null;
    const nh = huaAt(chart.lunar.yearGan), soul = chart.soul;
    const msOf = (i) => { const own = Z.majorsOf(chart.palaces[i]); return { own: own.length > 0, ms: own.length ? own : Z.majorsOf(chart.palaces[Z.opposite(i)]) }; };
    const nm = (ms) => ms.map((x) => x.name).join('、'), tempo = (ms) => (ms.some((x) => ZC.move.includes(x.name)) ? 'm' : 'q');
    const kwOf = (n) => (nt.star[n]?.kw || nt.auxKw?.[n] || '').replace('慾望', '好奇心').replace(/（(.+?)）/g, '、$1');
    // 命宮：平常的樣子
    const M = msOf(soul), ming = [];
    const me = M.ms.map((x) => ZC.star[x.name]?.me).filter(Boolean).map((q, j) => (j ? q.replace(/^放到日常裡，/, '') : q));
    if (M.own) ming.push(me.join(''));
    else if (M.ms.length) ming.push(ZC.empty.replace('{stars}', nm(M.ms)) + ZC.emptyLead.replace('{stars}', nm(M.ms)) + me.join('').replace(/^放到日常裡，(你)?/, ''));
    // 三方四正
    const idxs = Z.sanfang(soul), sf = [ZC.sfHead];
    const iOf = (n) => idxs.find((i) => pname(i) === n);
    for (const [n, [pal, f]] of Object.entries(ZC.roles)) { const i = iOf(n); if (i == null) continue; const R = msOf(i); if (!R.ms.length) continue; sf.push(`${pal}${R.own ? '' : '沒有主星，借對宮的'}${nm(R.ms)}：${R.ms.map((x) => ZC.star[x.name]?.[f]).filter(Boolean).map((q, j) => (j ? q.replace(/^在外面|^在錢上/, '') : q)).join('；')}。`); }
    const tm = (n) => { const i = n === '命宮' ? soul : iOf(n); const R = i == null ? null : msOf(i); return R?.ms.length ? tempo(R.ms) : null; };
    const c1 = tm('命宮'), c2 = tm('官祿'), c3 = tm('財帛'), c4 = tm('遷移');
    if (M.ms.length) { const W2 = iOf('官祿') != null ? msOf(iOf('官祿')).ms : [], M2 = iOf('財帛') != null ? msOf(iOf('財帛')).ms : [];
      ming.push((W2.length && M2.length && c1 && c2 ? ZC.link.replace('{own}', M.own ? '的' : '借來的').replace('{s}', M.ms.map((x) => x.name).join('和')).replace('{w}', W2.map((x) => x.name).join('和')).replace('{m}', M2.map((x) => x.name).join('和')).replace('{label}', ZC.label[c1 + c2]) : '') + (ZC.star[M.ms[0].name]?.need || ZC[tempo(M.ms) === 'm' ? 'dailyMove' : 'dailyStill']) + (M.ms.map((x) => ZC.star[x.name]?.watch).filter(Boolean)[0] || '')); }
    if (c1 && c2) sf.push(ZC.mingWork[c1 + c2]);
    if (c3 && c4) sf.push(ZC.moneyOut[c3 + c4]);
    const G = [], Bd = [];
    for (const i of idxs) { const pl = pn(pname(i)); for (const x of chart.palaces[i].stars) { const kn = ZC.auxGloss?.[x.name] ? `${x.name}（${ZC.auxGloss[x.name]}）` : x.name; if (Z.GOOD.includes(x.name)) G.push([pl, kn]); if (Z.BAD.includes(x.name)) Bd.push([pl, kn]); }
      for (const h of nh.filter((h) => h.idx === i)) (h.hua === '忌' ? Bd : G).push([pl, `${h.star}化${h.hua}`]); }
    const grp = (xs) => [[...new Set(xs.map((x) => x[0]))].join('、'), xs.map((x) => x[1]).join('、')];
    if (G.length) { const [a1, b1] = grp(G); sf.push(ZC.sfGood.replace('{pals}', a1).replace('{list}', b1)); }
    if (Bd.length) { const [a1, b1] = grp(Bd); sf.push(ZC.sfBad.replace('{pals}', a1).replace('{list}', b1)); }
    if (!G.length && !Bd.length) sf.push(ZC.sfNone);
    else { const v = G.length - Bd.length; sf.push(nt.sanfang.v[v >= 3 ? 'strong' : v >= 1 ? 'good' : v === 0 ? 'even' : 'hard']); }
    // 生年四化
    const hu = [ZC.huaHead];
    for (const k of ['祿', '權', '科', '忌']) { const h = nh.find((x) => x.hua === k); if (!h) continue; const n = pname(h.idx), kw = ZC.brings?.[h.star] || '', o = pname(Z.opposite(h.idx));
      hu.push(ZC.huaLead.replace('{star}', h.star).replace('{hua}', k).replace('{pal}', pn(n)) + (ZC.huaByPal[k][n] || '') + (kw ? ZC.huaStar[k].replace('{star}', h.star).replace('{kw}', kw) : '') + (k === '忌' ? ZC.chongLead.replace('{opp}', pn(o)) + (ZC.chong[o] || '') : '')); }
    const lu = nh.find((x) => x.hua === '祿'), ji = nh.find((x) => x.hua === '忌');
    if (lu && ji) { const la = area(pname(lu.idx)), ja = area(pname(ji.idx)), k = lu.idx === ji.idx ? 'same' : Z.opposite(lu.idx) === ji.idx ? 'opp' : Z.sanfang(lu.idx).includes(ji.idx) ? 'sf' : 'apart';
      hu.push(ZC.luji[k].replace('{lu}', la).replace('{ji}', ja)); }
    // 身宮
    const bn = pname(chart.body), body = [ZC.bodyHead, nt.body[bn] || ''];
    if (chart.body !== soul) { const bm = Z.majorsOf(chart.palaces[chart.body]); body.push(bm.length ? ZC.bodyStars.replace('{stars}', nm(bm)).replace('{kw}', bm.length === 1 ? kwOf(bm[0].name) : bm.map((x) => kwOf(x.name).split('、')[0]).join('、')) : ZC.bodyEmpty); }
    // 五行局、命主、身主
    const ju = nt.ju[String(chart.ju)] + nt.soulBody.replace('{soul}', chart.soulStar).replace('{body}', chart.bodyStar).replace('{st}', nt.mingzhu[chart.soulStar]).replace('{bt}', nt.shenzhu[chart.bodyStar]);
    const cl = (xs) => xs.filter(Boolean).map(spG);
    return { ming: cl(ming), basic: [{ title: '三方四正', paras: cl(sf) }, { title: '生年四化', paras: cl(hu) }, { title: '身宮', paras: cl([body.join('')]) }, { title: '五行局、命主、身主', paras: cl([ju]) }] };
  };
  /** 本命六類：每一類看一個主宮，主星寫成一段生活裡的樣子，生年四化、煞星、吉星各補一句接在那個情境後面，最後是建議 */
  const natalCats = () => {
    if (!chart) return [];
    const nh = huaAt(chart.lunar.yearGan), PRI = { 忌: 0, 祿: 1, 權: 2, 科: 3 }, out = [];
    const HG = { 左輔: '輔弼', 右弼: '輔弼', 天魁: '魁鉞', 天鉞: '魁鉞', 文昌: '昌曲', 文曲: '昌曲', 祿存: '祿存' };
    for (const c of CATS) {
      const ln = ZC.nat6Lead[c], mp = nIdx(ln), own = Z.majorsOf(chart.palaces[mp]), ms = own.length ? own : Z.majorsOf(chart.palaces[Z.opposite(mp)]);
      const lead = ms[0]?.name, base = lead && ZC.nat6[c][lead];
      if (!base) continue;
      const ps = [];
      if (!own.length) ps.push(ZC.nat6Empty.replace('{pal}', pn(ln)).replace('{opp}', pn(pname(Z.opposite(mp)))).replace('{stars}', ms.map((x) => x.name).join('、')));
      ps.push(base[0]);
      if (ms[1] && ZC.nat6Pair[c][ms[1].name]) ps.push(ZC.nat6Pair[c][ms[1].name]);
      const around = Z.sanfang(mp).filter((i) => i !== mp);
      const sha = [...shaOf(mp), ...around.flatMap((i) => shaOf(i))].filter((x) => ZC.nat6Sha[c][x]);
      const pickV = (v) => (Array.isArray(v) ? v[(mp + nh.reduce((t, x) => t + x.idx, 0)) % v.length] : v);
      if (sha[0]) ps.push(pickV(ZC.nat6Sha[c][sha[0]]));
      const hz = nh.filter((x) => x.idx === mp).sort((a, b) => PRI[a.hua] - PRI[b.hua])[0];
      if (hz) ps.push((sha[0] && hz.hua !== '忌' ? '不過' : '') + ZC.nat6Hua[c][hz.hua]);
      const sn = ZC.nat6Sec[c], si = sn ? nIdx(sn) : -1;
      if (si >= 0) { const h2 = nh.filter((x) => x.idx === si).sort((a, b) => PRI[a.hua] - PRI[b.hua])[0], s2 = shaOf(si).find((x) => x !== sha[0]), T = ZC.nat6SecTxt[c];
        const line = h2 && (h2.hua === '忌' || h2.hua === '祿') ? T[h2.hua] : s2 ? T.sha.replace('{pal}', pn(sn)).replace('{s}', s2).replace('{eff}', (ZC.nat6SecEff[c] || ZC.nat6SecEff.g)[s2] || ZC.nat6SecEff.g[s2]) : h2 ? T[h2.hua] : '';
        if (line) ps.push(line); }
      const gs = [mp, ...around].flatMap((i) => chart.palaces[i].stars.map((x) => HG[x.name])).filter(Boolean);
      if (gs[0] && ps.length < 5) ps.push(ZC.nat6Help[c][gs[0]]);
      const cat = { key: c, by: `看${pn(ln)}的主星、生年四化、煞星和吉星`, paras: [ps.join(''), `建議：${base[1]}。`].map(spG), flat: false };
      if (c === '感情') {
        const fq = chart.palaces[nIdx('夫妻')], fh = fq.stars.filter((x) => x.hua).sort((a, b) => PRI[a.hua] - PRI[b.hua])[0];
        const nG = fq.stars.filter((x) => Z.GOOD.includes(x.name)).length, nB = fq.stars.filter((x) => Z.BAD.includes(x.name)).length;
        const tk = fh ? fh.hua : !Z.majorsOf(fq).length ? 'empty' : nB > nG ? 'sha' : nG ? 'good' : 'plain', T = nt.cat.tail[tk];
        if (T) { cat.single = T.s; cat.partner = T.p; }
      }
      out.push(cat);
    }
    return out;
  };
  /** 本命頁的大限：這十年的重心之後，寫比較順和要多花心力的事 */
  const natalDecade = (idx) => {
    if (!chart || idx == null || idx < 0) return '';
    const hs = huaAt(chart.palaces[idx].gan), lu = g(hs, '祿'), ji = g(hs, '忌'), ln = pname(lu.idx), jn = pname(ji.idx);
    return spG((lu.idx === ji.idx ? ZC.decSame : ZC.decLead).replace('{lu}', area(ln)).replace('{lut}', ZC.decLu[ln]).replace('{ji}', area(jn)).replace('{jit}', ZC.decJi[jn]));
  };
  return {
    natalCats,
    natalCore,
    natalDecade,
    id: 'ziwei', name: '紫微', hasChart: !!chart, chart, texts: t, noScore: true,
    periodsInMonth, periodAt,
    detail(p) {
      const head = `${p.raw.yearGz}年・${md(p.start)} 起，到 ${md(p.end)} 前`;
      const note = p.raw.fromLeap ? `這一段從閏${Z.MONTH_NAME[p.raw.fromLeap]}十六開始：閏月以十五日為界，後半個月算${mName(p.raw)}。` : p.raw.leapPart ? `這一段包含閏${mName(p.raw)}的前十五天：閏月以十五日為界，前半個月仍算${mName(p.raw)}。` : null;
      if (!chart) return { title: p.title, sub: head, note, paras: [t.noTime], items: [], events: [] };
      const h = p.h, hs = p.hua;
      const paras = [t.flowPalace.monthly[pname(h.monthly.idx)]];
      const yhs = huaAt(h.yearly.gan);
      const mj = g(hs, '忌'), ml = g(hs, '祿'), yj = g(yhs, '忌'), yl = g(yhs, '祿');
      const combos = [];
      if (mj.idx === yj.idx) combos.push({ idx: mj.idx, text: fillC(t.combo.monthJiYearJi, mj.idx), tone: -1 });
      if (ml.idx === yj.idx) combos.push({ idx: ml.idx, text: fillC(t.combo.monthLuYearJi, ml.idx), tone: 1 });
      if (mj.idx === yl.idx) combos.push({ idx: mj.idx, text: fillC(t.combo.monthJiYearLu, mj.idx), tone: -1 });
      const cats = zwCats({ layer: '流月', when: '這個月', base: h.monthly.idx, hs, combos, flowLines: false, all: false });
      deepZ(cats.cats, { layer: '流月', when: '這個月', base: h.monthly.idx, hs });
      const mFacts = zwFacts(hs, new Map(combos.map((c) => [`${c.idx}|${c.tone < 0 ? '忌' : '祿'}`, 1])));
      zwRewrite(cats.cats, { Y: '這個月', base: h.monthly.idx, facts: mFacts, seed: p.start.getMonth(), hs });
      const mMore = D.mMain.replace('{yj}', pn(pname(yj.idx))).replace('{mj}', pn(pname(mj.idx))).replace('{rel}', D.mRel[mj.idx === yj.idx ? 'same' : 'diff']);
      const sp = sumParts(hs, h.monthly.idx);
      const summary = `這個月的重心在「${area(pname(h.monthly.idx))}」${sp.head}。${sp.rest}這個月適合${t.advice['祿'][pname(ml.idx)].replace(/。$/, '')}。`;
      const mb = zwBox(cats.cats, mFacts, '這個月', h.monthly.idx, '', '');
      return { title: p.title, sub: head, note, summary: mb.s1, summaryMore: mb.more, summaryFold: [summary, mMore], basis: `流月（${h.monthly.gz}月）命宮在本命${pn(pname(h.monthly.idx))}；${sp.basis}`, paras, cats: cats.cats, flat: cats.flat, items: [], events: [], view: flowView(h.monthly.idx, '月', '月', hs, h.decadal && !h.decadal.childhood ? h.decadal.idx : -1) };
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
          out.push({ date: m.start, label: `${md(m.start)} 進入${p.title}${p.badge ? `（${p.plain}；${p.badge}）` : ''}`, period: p });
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
        const hs = huaAt(p.gan), hl = g(hs, '祿'), hj = g(hs, '忌');
        const cell = (x) => ({ star: x.star, pal: pn(pname(x.idx)), cat: catOf(x.idx) });
        return { k, idx: p.idx, title: `${pn(p.name)}大限`, lu: cell(hl), ji: cell(hj), gz: p.gan + p.zhi, years: `${y0 + p.decadal.from - 1}–${y0 + p.decadal.to - 1}`, ages: `${p.decadal.from}–${p.decadal.to} 歲`, startYear: y0 + p.decadal.from - 1, endYear: y0 + p.decadal.to - 1,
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
      const nh = huaAt(chart.lunar.yearGan);
      const dj = g(hs, '忌'), dl = g(hs, '祿'), nj = g(nh, '忌'), nl = g(nh, '祿');
      const combos = [];
      if (dj.idx === nj.idx) combos.push({ idx: dj.idx, text: fillC(t.combo.decDoubleJi, dj.idx), tone: -1 });
      if (dl.idx === nj.idx) combos.push({ idx: dl.idx, text: fillC(t.combo.decLuOnJi, dl.idx), tone: 1 });
      if (dj.idx === nl.idx && dj.idx !== nj.idx) combos.push({ idx: dj.idx, text: fillC(t.combo.decJiOnLu, dj.idx), tone: -1 });
      const co = zwCats({ layer: '大限', when: '這十年', base: r.idx, hs, combos, tag: tagDec });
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
        const hl = g(yh, '祿'), hj = g(yh, '忌');
        years.push({ y, gz: h.yearly.gz, flow: pn(pname(h.yearly.idx)), lu: { star: hl.star, pal: pn(pname(hl.idx)), cat: catOf(hl.idx) }, ji: { star: hj.star, pal: pn(pname(hj.idx)), cat: catOf(hj.idx) } });
      }
      const units = years.map((yy) => { const yh = huaAt(at(new Date(yy.y, 6, 1)).yearly.gan); return { name: `${yy.y} 年`, y: yy.y, hs: yh, lab: (x, k, fu) => (fu ? D.yLabFu : D.yLab).replace('{y}', yy.y).replace('{star}', x.star).replace('{hua}', k).replace('{pal}', pn(pname(x.idx))) }; });
      deepZ(co.cats, { layer: '大限', when: '這十年', base: r.idx, hs, units, yr: true });
      const dFacts = zwFacts(hs, new Map(combos.map((c) => [`${c.idx}|${c.tone < 0 ? '忌' : '祿'}`, 1])));
      zwRewrite(co.cats, { Y: '這十年', base: r.idx, facts: dFacts, units: units.map((u) => ({ hs: u.hs, ord: u.y, y: u.y, label: `${u.y} 年` })), seed: r.startYear, hs });
      const dkp = units.filter((u) => g(u.hs, '祿').idx === dj.idx).slice(0, 2), dkn = units.filter((u) => g(u.hs, '忌').idx === dj.idx).slice(0, 2);
      const dkpl = dkp.map((u) => D.dKeyP.replace('{y}', u.y).replace('{pal}', pn(pname(dj.idx))).replace('{why}', D.luOnJi)).join('、'), dknl = dkn.map((u) => D.dKeyN.replace('{y}', u.y).replace('{pal}', pn(pname(dj.idx)))).join('、');
      const dMore = dkp.length && dkn.length ? D.dKey.both.replace('{p}', dkpl).replace('{n}', dknl) : dkp.length ? D.dKey.p.replace('{p}', dkpl) : dkn.length ? D.dKey.n.replace('{n}', dknl) : '';
      const sp = sumParts(hs, r.idx);
      const summary = `這十年（${r.ages}，${r.years}）的重心在「${area(p.name)}」${sp.head}。${sp.rest}${t.advice['忌'][pname(dj.idx)].replace(/^今年/, '這十年')}`;
      const yLabZ = (u, k) => { const x = g(u.hs, k), sh = shOf(x.star, k, catOf(x.idx)), ps = (ZS.psub[pname(x.idx)] || '').replace(/，$/, ''); return `${u.y} 年${sh ? `，${ps}${sh.how}` : ''}`; };
      const dTxtZ = co.cats.flatMap((c) => c.paras || []).join(''), saidY = (u) => dTxtZ.includes(`${u.y} 年`);
      const dbC = [...dkp, ...units.filter((u) => CATS.some((c) => inCat(c, g(u.hs, '祿').idx)))], dwC = [...dkn, ...units.filter((u) => CATS.some((c) => inCat(c, g(u.hs, '忌').idx)))];
      const dbU = dbC.find(saidY) || dkp[0], dwU = dwC.find((u) => saidY(u) && u !== dbU) || dkn[0];
      const db = zwBox(co.cats, dFacts, '這十年', r.idx, dbU ? yLabZ(dbU, '祿') : '', dwU ? yLabZ(dwU, '忌') : '');
      return { title: r.title, sub: `${r.years}・${r.ages}・${p.gan}${p.zhi}`, summary: db.s1, summaryMore: db.more, summaryFold: [summary, ...(dMore ? [dMore.replace(/([\p{Script=Han}])(\d)/gu, '$1 $2')] : [])], basis: `大限命宮在本命${pn(p.name)}；${sp.basis}`, paras, cats: co.cats, years, view: flowView(r.idx, '限', '限', hs, r.idx) };
    },
    year(y) {
      const ms = months(y).map(wrap);
      const head = { title: `${y} ${ms[0].raw.yearGz}年`, sub: `農曆正月初一（${md(ms[0].start)}）起，到隔年正月初一（${md(ms[11].end)}）前`, periods: ms, barLabel: (p) => p.short };
      if (!chart) return { ...head, paras: [t.noTime], items: [] };
      const d = yearData(y);
      return { ...head, summary: d.summary, summaryMore: d.summaryMore, summaryFold: d.summaryFold, basis: d.basis, paras: d.paras, cats: d.cats, flat: d.flat, items: [], view: flowView(d.h.yearly.idx, '年', '年', d.hs, d.h.decadal && !d.h.decadal.childhood ? d.h.decadal.idx : -1) };
    },
    tag(date) {
      const p = periodAt(date);
      return p ? { text: `${p.raw.yearGz}年・${p.title}${p.badge ? `・${p.plain}（${p.badge}）` : ''}`, period: p } : null;
    },
    rules: [
      '排盤：用出生日期換算農曆，年干支以正月初一換年（八字以立春換年，兩套的年干支在立春和春節之間可能不同）。時辰差一個，整張盤都不同。選了出生地，就會依當地當年的日光節約時間換成標準時間再定時辰。真太陽時（照出生地看到太陽的位置定的時間）是選項，預設不用；在出生資料打開後，時辰照真太陽時定。',
      '晚子時（23:00–23:59）算當天的子時，跟八字的日柱一致，不換到隔天。',
      '閏月以十五日為界：閏月初一到十五算本月，十六日以後算下個月。出生在閏月、流月遇到閏月都照這個規則。',
      '安星：十四主星、左輔右弼、文昌文曲、天魁天鉞、祿存、天馬、擎羊陀羅、火星鈴星、地空地劫。火星鈴星依年支和時辰起，地空地劫依時辰起。亮度分廟、旺、得、利、平、不、陷。安星規則和亮度表依 iztro 2.7.1 的預設設定。',
      '四化表：甲廉破武陽、乙機梁紫陰、丙同機昌廉、丁陰同機巨、戊貪陰弼機、己武貪梁曲、庚陽武陰同、辛巨陽曲昌、壬梁紫左武、癸破巨陰貪。庚、壬、戊干在各派有不同說法，網站用上面這一套。',
      '大限：陽男陰女從命宮順時針走，陰男陽女逆時針走，起運歲數等於五行局數，每宮十年（虛歲）。沒填性別就不排大限。大限四化用大限宮位的天干起。',
      '流年：以正月初一換年，流年命宮在當年地支的宮位，流年四化用當年天干起。虛歲以正月初一加一歲。',
      '流月：以農曆月為一段，月份照西曆日期標出起訖。流月命宮用斗君起：從流年命宮逆數到出生月，再順數到出生時辰，是正月的宮位，之後每月順推一宮；有的流派直接用月支，網站用斗君。流月四化用當月天干（五虎遁）起。',
      '六類：十二宮分成感情（夫妻、子女）、工作（官祿、父母）、財務（財帛、田宅）、人際（交友、兄弟）、健康（疾厄；化忌沖福德也算）、自我（命宮、遷移、福德），四化依落點歸類。大限、流年、流月各以自己的命宮起十二宮：感情看這一層的夫妻宮落在本命哪一宮、宮裡的星和四化；大限、流年另寫這一層的官祿、財帛、交友、疾厄宮。流月只列有變化的類別，感情每個月都寫。',
      '每一段大限的解讀：大限命宮落在本命哪一宮、宮內主星（空宮借對宮）、大限四化落點和化忌沖對宮、大限四化疊上生年四化（忌上加忌、祿入生年忌宮、忌入生年祿宮），再看大限命宮的三方四正有幾顆六吉星、六煞星和大限祿權科忌，助力和阻力相減判斷整體。十年裡每一年列出流年命宮和流年化忌的宮位。',
      '紫微斗數不打分數：每年、每個月都有三個吉化和一個化忌，算總分會天生偏正，而且紫微本來就分宮看，所以只寫四化落在哪一宮，沒有等級。',
    ],
  };
}

export const LEVEL_TABLE = B.LEVELS;
