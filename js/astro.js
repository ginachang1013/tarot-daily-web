// 星座行運：用 astronomy-engine（Don Cross，MIT）算行星黃經（回歸黃道、當日分點），
// 再用固定的參考規則（行運行星對本命點的相位）給分。規則是簡化版，不是準確預測。
import { birthMoment, clockNote } from './places.js';

export const SIGNS = ['牡羊', '金牛', '雙子', '巨蟹', '獅子', '處女', '天秤', '天蠍', '射手', '摩羯', '水瓶', '雙魚'];
export const signOf = (lon) => Math.floor(norm(lon) / 30);
export const signName = (lon) => SIGNS[signOf(lon)] + '座';
export const degIn = (lon) => Math.floor(norm(lon) % 30);
/** 星座內的度分，例如 24°28′（四捨五入到分） */
export function degMin(lon) {
  let total = Math.round((norm(lon) % 30) * 60);
  if (total >= 1800) total = 1799;
  return `${Math.floor(total / 60)}°${String(total % 60).padStart(2, '0')}′`;
}
const norm = (x) => ((x % 360) + 360) % 360;
const wrap180 = (x) => { const v = norm(x); return v > 180 ? v - 360 : v; };

export const PLANETS = [
  { key: 'Sun', zh: '太陽' }, { key: 'Moon', zh: '月亮' }, { key: 'Mercury', zh: '水星' }, { key: 'Venus', zh: '金星' },
  { key: 'Mars', zh: '火星' }, { key: 'Jupiter', zh: '木星' }, { key: 'Saturn', zh: '土星' }, { key: 'Uranus', zh: '天王星' },
  { key: 'Neptune', zh: '海王星' }, { key: 'Pluto', zh: '冥王星' },
];
export const ZH = Object.fromEntries(PLANETS.map((p) => [p.key, p.zh]));
Object.assign(ZH, { ASC: '上升', MC: '天頂' });

// 行運行星：權重、慢行星用容許度、合相的性質
const TRANSIT = {
  Sun: { w: 0.5, exact: true, conj: 0 }, Mercury: { w: 0.5, exact: true, conj: 0 }, Venus: { w: 0.5, exact: true, conj: 1 },
  Mars: { w: 1, exact: true, conj: -1 },
  Jupiter: { w: 2, orb: 2, conj: 1, hard: 0.5 }, Saturn: { w: 2, orb: 2, conj: -1 },
  Uranus: { w: 1.5, orb: 2, conj: -1 }, Neptune: { w: 1.5, orb: 2, conj: 0 }, Pluto: { w: 1.5, orb: 2, conj: -1 },
};
export const TRANSIT_RULES = TRANSIT;
export const ASPECTS = [
  { a: 0, name: '合', nature: 'conj' }, { a: 60, name: '六合', nature: 'soft' }, { a: 90, name: '四分', nature: 'hard' },
  { a: 120, name: '三分', nature: 'soft' }, { a: 180, name: '對沖', nature: 'hard' },
];

let libPromise = null;
export function loadAstronomy() {
  if (globalThis.Astronomy) return Promise.resolve(globalThis.Astronomy);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/astronomy.min.js';
      s.onload = () => resolve(globalThis.Astronomy);
      s.onerror = () => { libPromise = null; reject(new Error('天文資料載入失敗')); };
      document.head.appendChild(s);
    });
  }
  return libPromise;
}

/** 某天體在某時刻的地心黃經（當日黃道） */
export function lonOf(A, body, date) {
  if (body === 'Moon') return norm(A.EclipticGeoMoon(date).lon);
  const v = A.GeoVector(body, date, true);
  return norm(A.SphereFromVector(A.RotateVector(A.Rotation_EQJ_ECT(date), v)).lon);
}

/** 出生地的鐘面時間轉成 UTC 時刻（依當時實際的時差） */
const birthUTC = (birth, hh, mm) => birthMoment(birth, hh, mm).utc;

/** 上升與天頂（度），用整宮制 */
const RAD = Math.PI / 180;

/** 上升、天頂，以及算宮頭要用的 RAMC、黃赤交角、緯度（弧度） */
function angles(A, date, lat, lon) {
  const gast = A.SiderealTime(date);
  const ramc = ((gast * 15 + lon) % 360 + 360) % 360 * RAD;
  const eps = A.e_tilt(A.MakeTime(date)).tobl * RAD;
  const phi = lat * RAD;
  const mc = norm(Math.atan2(Math.sin(ramc), Math.cos(ramc) * Math.cos(eps)) / RAD);
  const asc = norm(Math.atan2(Math.cos(ramc), -(Math.sin(ramc) * Math.cos(eps) + Math.tan(phi) * Math.sin(eps))) / RAD);
  return { asc, mc, ramc, eps, phi };
}

/**
 * 普拉西度制宮頭。每個宮頭是「走完自己晝弧（或夜弧）的三分之一、三分之二」的黃道點，
 * 用迭代求解：赤經 α = RAMC + k × 半弧，黃經由 α 反推，再用新的赤緯重算半弧。
 * 緯度太高（約 66° 以上）時有些點永不升落，算不出來，回傳 null，由呼叫端退回整宮制。
 */
export function placidusCusps({ asc, mc, ramc, eps, phi }) {
  const lonFromRA = (a) => norm(Math.atan2(Math.sin(a), Math.cos(a) * Math.cos(eps)) / RAD);
  const solve = (frac, below) => {
    let lam = lonFromRA(ramc + frac * Math.PI / 2);
    for (let i = 0; i < 60; i++) {
      const dec = Math.asin(Math.sin(eps) * Math.sin(lam * RAD));
      const x = Math.tan(phi) * Math.tan(dec);
      if (Math.abs(x) >= 1) return null;
      const dsa = Math.acos(-x); // 晝半弧（弧度）
      // 東方地平上：時角往東 frac×晝半弧；地平下：從天底往回 frac×夜半弧
      const a = below ? ramc + Math.PI - frac * (Math.PI - dsa) : ramc + frac * dsa;
      const next = lonFromRA(a);
      if (Math.abs(wrap180(next - lam)) < 1e-7) return next;
      lam = next;
    }
    return lam;
  };
  const c11 = solve(1 / 3, false), c12 = solve(2 / 3, false), c2 = solve(2 / 3, true), c3 = solve(1 / 3, true);
  if ([c11, c12, c2, c3].some((c) => c === null || !Number.isFinite(c))) return null;
  const cusps = [asc, c2, c3, norm(mc + 180), norm(c11 + 180), norm(c12 + 180), norm(asc + 180), norm(c2 + 180), norm(c3 + 180), mc, c11, c12];
  return cusps;
}

export const HOUSE_SYSTEMS = [['placidus', '普拉西度制'], ['whole', '整宮制']];

/**
 * 本命星盤。birth = { date, time, place: { name, lat, lon, tz } | null }
 * 只有日期：用出生地中午排，月亮只列參考、不拿來計分；有時間：月亮準確；有時間＋地點：上升、天頂、宮位。
 */
export function natalAstro(A, birth, { houseSystem = 'placidus' } = {}) {
  const hasTime = !!birth.time;
  const hasPlace = hasTime && !!birth.place && Number.isFinite(birth.place.lat);
  const [hh, mm] = hasTime ? birth.time.split(':').map(Number) : [12, 0];
  const t = birthUTC(birth, hh, mm);
  const bodies = PLANETS.map((p) => {
    return { key: p.key, zh: p.zh, lon: lonOf(A, p.key, t), retro: p.key !== 'Sun' && p.key !== 'Moon' && speedOf(A, p.key, t.getTime()) < 0 };
  });
  const notes = [];
  if (!hasTime) {
    const a = birthUTC(birth, 0, 0), b = birthUTC(birth, 23, 59);
    if (signOf(lonOf(A, 'Sun', a)) !== signOf(lonOf(A, 'Sun', b))) notes.push('出生當天太陽剛好換星座，要看出生時間才知道是哪一座；這裡用中午算。');
    if (signOf(lonOf(A, 'Moon', a)) !== signOf(lonOf(A, 'Moon', b))) notes.push('出生當天月亮換了星座，沒有時間無法確定月亮星座。');
    notes.push('沒有出生時間：月亮一天走 13 度左右，位置只是大概，不拿來計分；也沒有上升和宮位。');
  } else if (!hasPlace) {
    notes.push('沒有出生地點：算不出上升星座和宮位。');
  }
  const cn = clockNote(birth);
  if (cn) notes.push(cn);
  let asc = null, mc = null, cusps = null, system = null;
  if (hasPlace) {
    const ang = angles(A, t, birth.place.lat, birth.place.lon);
    ({ asc, mc } = ang);
    system = houseSystem;
    if (houseSystem === 'placidus') {
      cusps = placidusCusps(ang);
      if (!cusps) { system = 'whole'; notes.push('出生地緯度太高，普拉西度制算不出宮頭，這裡改用整宮制。'); }
    }
    if (system === 'whole') cusps = [...Array(12)].map((_, i) => norm(signOf(asc) * 30 + i * 30));
  }
  const points = bodies.filter((b) => ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars'].includes(b.key) && (b.key !== 'Moon' || hasTime))
    .map((b) => ({ key: b.key, lon: b.lon }));
  if (hasPlace) points.push({ key: 'ASC', lon: asc }, { key: 'MC', lon: mc });
  // 落在哪一宮：從第 1 宮頭往後數，落在哪兩個宮頭之間
  const house = (lon) => {
    if (!cusps) return null;
    for (let i = 0; i < 12; i++) {
      const a = cusps[i], b = cusps[(i + 1) % 12];
      if (norm(lon - a) < norm(b - a)) return i + 1;
    }
    return 12;
  };
  for (const b of bodies) b.house = house(b.lon);
  return { birth, hasTime, hasPlace, bodies, asc, mc, cusps, system, points, notes, house };
}

/** 某個時刻的行進速度（前後六小時的黃經差）；負的就是逆行 */
const H6 = 6 * 3600000;
const speedOf = (A, body, ms) => wrap180(lonOf(A, body, new Date(ms + H6)) - lonOf(A, body, new Date(ms - H6)));
/** 二分法：f 在 t0 和 t1 之間從假變真，找出變的時刻 */
const bisectAt = (t0, t1, f, n = 24) => { let lo = t0, hi = t1; for (let i = 0; i < n; i++) { const mid = (lo + hi) / 2; if (f(mid)) hi = mid; else lo = mid; } return new Date(hi); };

/** 每天午夜的黃經；快取同一天的計算 */
const lonCache = new Map();
function dailyLon(A, body, date) {
  const k = body + date.getTime();
  if (!lonCache.has(k)) {
    if (lonCache.size > 20000) lonCache.clear();
    lonCache.set(k, lonOf(A, body, date));
  }
  return lonCache.get(k);
}
/** 從 from 到 to（含）每天的午夜。相鄰兩段共用交界的那個午夜，月底才不會漏算 */
function midnights(from, to) {
  const days = [];
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) days.push(d);
  days.push(to);
  return days;
}
const ptsOf = (rule, asp) => (asp.nature === 'soft' ? 1 : asp.nature === 'hard' ? -(rule.hard ?? 1) : rule.conj) * rule.w;
const anglesOf = (a) => (a === 0 || a === 180 ? [a] : [a, 360 - a]);

/**
 * 行運相位：快行星看這段時間有沒有剛好成相（跨過精準點的時刻），慢行星看有沒有進到容許度內，
 * 並記下在容許度內的期間 spans（from 或 to 是 null 代表從這段時間之前就開始、之後才結束）。
 */
export function transitHits(A, natal, from, to, { slowOnly = false } = {}) {
  const days = midnights(from, to);
  const hits = [];
  for (const [body, rule] of Object.entries(TRANSIT)) {
    if (slowOnly && rule.exact) continue;
    const lons = days.map((d) => dailyLon(A, body, d));
    for (const pt of natal.points) {
      for (const asp of ASPECTS) {
        let found = null;
        for (const tgt of anglesOf(asp.a)) {
          const off = lons.map((l) => wrap180(l - pt.lon - tgt));
          if (rule.exact) {
            for (let i = 0; i < off.length - 1; i++) {
              const s1 = Math.sign(off[i + 1]) || 1;
              if ((Math.sign(off[i]) || 1) === s1 || Math.abs(off[i] - off[i + 1]) > 20) continue;
              const date = bisectAt(days[i].getTime(), days[i + 1].getTime(), (m) => (Math.sign(wrap180(lonOf(A, body, new Date(m)) - pt.lon - tgt)) || 1) === s1);
              if (!found || date < found.date) found = { date: date < to ? date : new Date(to.getTime() - 1) };
              break;
            }
          } else {
            let best = Infinity, at = -1;
            const spans = [];
            off.forEach((o, i) => {
              if (Math.abs(o) < best) { best = Math.abs(o); at = i; }
              if (Math.abs(o) > rule.orb) return;
              const last = spans[spans.length - 1];
              if (last && last.i1 === i - 1) last.i1 = i; else spans.push({ i0: i, i1: i });
            });
            if (best <= rule.orb && (!found || best < found.orb)) {
              found = { date: days[at], orb: best, spans: spans.map((x) => ({ from: x.i0 ? days[x.i0] : null, to: x.i1 < days.length - 1 ? days[x.i1] : null })) };
            }
          }
        }
        if (!found) continue;
        hits.push({ body, point: pt.key, aspect: asp.name, nature: asp.nature === 'conj' ? (rule.conj > 0 ? 'soft' : rule.conj < 0 ? 'hard' : 'conj') : asp.nature, date: found.date, orb: found.orb, spans: found.spans, slow: !rule.exact, pts: ptsOf(rule, asp) });
      }
    }
  }
  hits.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts) || a.date - b.date);
  return hits;
}

/** 等級的分界。年度和每月的相位數不同，起伏大小也不同，所以各有一組 */
const levelsOf = (hi, lo) => [
  { min: hi, name: '有利', dots: 5 },
  { min: lo, name: '略有利', dots: 4 },
  { min: -lo, name: '持平', dots: 3, open: true },
  { min: -hi, name: '略費力', dots: 2, open: true },
  { min: -Infinity, name: '費力', dots: 1 },
];
export const YEAR_LEVELS = levelsOf(7, 2), MONTH_LEVELS = levelsOf(4.5, 1.5);
const levelIn = (levels, score) => levels.find((l) => (l.open ? score > l.min : score >= l.min));

/**
 * 個人平均：這張星盤平常一年、一個月大約會有幾分。三分、六合比四分、對沖多，不扣掉平均的話大多數年份天生偏加分。
 * 慢行星用 2012–2041 這三十年（木星走兩圈半、土星走一圈）每十天取樣來平均；
 * 快行星走得快，用它們一年平均經過每個本命點的次數直接算。
 */
const BASE_Y0 = 2012, BASE_YEARS = 30, STEP_D = 10, DAY = 86400000;
const FAST_MEAN = 0.177; // 每個本命點每個月的平均：太陽 0.5×1、水星 0.5×1×1.15、金星 0.5×2×1.05、火星 0，再除以 12
let slowTable = null;
function slowSeries(A) {
  if (slowTable) return slowTable;
  const t0 = Date.UTC(BASE_Y0, 0, 1), n = Math.ceil(BASE_YEARS * 365.25 / STEP_D) + 1;
  slowTable = Object.entries(TRANSIT).filter(([, r]) => !r.exact).map(([body, rule]) => ({ rule, lons: Array.from({ length: n }, (_, i) => lonOf(A, body, new Date(t0 + i * STEP_D * DAY))) }));
  return slowTable;
}
export function baseline(A, natal) {
  if (natal._base) return natal._base;
  let ySum = 0, mSum = 0;
  const perY = 365.25 / STEP_D, perM = perY / 12; // 一年、一個月各有幾個取樣點
  for (const { rule, lons } of slowSeries(A)) for (const pt of natal.points) for (const asp of ASPECTS) {
    const ys = new Set(), ms = new Set();
    for (const tgt of anglesOf(asp.a)) {
      let prev = null;
      lons.forEach((l, i) => {
        const o = wrap180(l - pt.lon - tgt);
        if (Math.abs(o) <= rule.orb || (prev !== null && Math.sign(prev) !== Math.sign(o) && Math.abs(prev - o) < 20)) { ys.add(Math.floor(i / perY)); ms.add(Math.floor(i / perM)); }
        prev = o;
      });
    }
    ySum += ys.size * ptsOf(rule, asp); mSum += ms.size * ptsOf(rule, asp);
  }
  const r1 = (x) => Math.round(x * 10) / 10;
  natal._base = { year: r1(ySum / BASE_YEARS), month: r1(mSum / (BASE_YEARS * 12) + FAST_MEAN * natal.points.length) };
  return natal._base;
}
const scored = (items, base, levels) => {
  const score = Math.round((items.reduce((s, i) => s + i.pts, 0) - base) * 10) / 10;
  return { items, base, score, level: levelIn(levels, score) };
};

/** 一個西曆月份的分數 */
export function monthScore(A, natal, y, m) {
  const from = new Date(y, m, 1), to = new Date(y, m + 1, 1);
  return { from, to, ...scored(transitHits(A, natal, from, to), baseline(A, natal).month, MONTH_LEVELS) };
}

/** 一年：只看慢行星（木星到冥王星）有進到容許度的相位 */
export function yearScore(A, natal, y) {
  return scored(transitHits(A, natal, new Date(y, 0, 1), new Date(y + 1, 0, 1), { slowOnly: true }), baseline(A, natal).year, YEAR_LEVELS);
}

/** 一段時間裡的天象：新月、滿月、日月食、太陽換座、水金火逆行起訖 */
export function skyEvents(A, from, to) {
  const out = [];
  for (const [ang, name] of [[0, '新月'], [180, '滿月']]) {
    let t = from;
    for (;;) {
      const r = A.SearchMoonPhase(ang, t, 40);
      if (!r || r.date >= to) break;
      out.push({ date: r.date, kind: ang ? 'full' : 'new', label: `${name}（${signName(lonOf(A, 'Moon', r.date))}）`, short: name });
      t = new Date(r.date.getTime() + 86400000);
    }
  }
  for (let e = A.SearchLunarEclipse(from); e.peak.date < to; e = A.NextLunarEclipse(e.peak)) {
    out.push({ date: e.peak.date, kind: 'eclipse', label: `月食（${{ penumbral: '半影', partial: '偏', total: '全' }[e.kind] || ''}食）`, short: '月食' });
  }
  for (let e = A.SearchGlobalSolarEclipse(from); e.peak.date < to; e = A.NextGlobalSolarEclipse(e.peak)) {
    out.push({ date: e.peak.date, kind: 'eclipse', label: `日食（${{ partial: '偏', annular: '環', total: '全', hybrid: '混合' }[e.kind] || ''}食，不一定在台灣看得到）`, short: '日食' });
  }
  // 每天午夜取樣，找太陽換座和逆行起訖，再用二分法找出時刻
  const days = midnights(from, to);
  for (let i = 0; i < days.length - 1; i++) {
    const t0 = days[i].getTime(), t1 = days[i + 1].getTime();
    const s0 = signOf(dailyLon(A, 'Sun', days[i])), s1 = signOf(dailyLon(A, 'Sun', days[i + 1]));
    if (s0 !== s1) out.push({ date: bisectAt(t0, t1, (m) => signOf(lonOf(A, 'Sun', new Date(m))) === s1), kind: 'ingress', label: `太陽進入${SIGNS[s1]}座`, short: `→${SIGNS[s1]}` });
  }
  for (const b of ['Mercury', 'Venus', 'Mars']) {
    let prev = speedOf(A, b, days[0].getTime()) < 0;
    for (let i = 1; i < days.length; i++) {
      const now = speedOf(A, b, days[i].getTime()) < 0;
      if (now !== prev) {
        const date = bisectAt(days[i - 1].getTime(), days[i].getTime(), (m) => (speedOf(A, b, m) < 0) === now);
        const sign = signName(lonOf(A, b, date));
        out.push(now ? { date, kind: 'retro', body: b, label: `${ZH[b]}開始逆行（${sign}）`, short: `${ZH[b][0]}逆起` } : { date, kind: 'direct', body: b, label: `${ZH[b]}結束逆行（${sign}）`, short: `${ZH[b][0]}逆止` });
      }
      prev = now;
    }
  }
  out.sort((a, b) => a.date - b.date);
  return out;
}

/** 某一天：太陽在哪一座、哪些行星在逆行 */
export function skyAt(A, date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const retro = ['Mercury', 'Venus', 'Mars'].filter((b) => speedOf(A, b, d.getTime()) < 0);
  return { sun: signName(dailyLon(A, 'Sun', d)), retro };
}

/**
 * 慢行星今年的行程：年初在哪一座、哪一宮，以及每一次換星座、換宮的時刻。
 * 逆行退回前一座或前一宮也算一次（back: true），所以來回進出都會列出。
 */
export function slowPlanetsOfYear(A, natal, y, bodies = ['Jupiter', 'Saturn']) {
  const hasH = !!natal?.cusps;
  const houseOf = (lon) => (hasH ? natal.house(lon) : null);
  const step = (a, b) => ((b - a + 12) % 12); // 1 = 往前一格，11 = 退回一格
  return bodies.map((body) => {
    const t0 = new Date(y, 0, 1, 0, 0, 0), end = new Date(y + 1, 0, 1, 0, 0, 0);
    let prevT = t0, prevLon = lonOf(A, body, t0);
    const start = { sign: signOf(prevLon), house: houseOf(prevLon) };
    const events = [];
    for (let t = new Date(y, 0, 2, 0, 0, 0); t <= end; t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0, 0)) {
      const lon = lonOf(A, body, t);
      // 同一天內可能同時換座又換宮：分開用二分法找時刻
      const kinds = [];
      if (signOf(lon) !== signOf(prevLon)) kinds.push(['sign', signOf]);
      if (hasH && houseOf(lon) !== houseOf(prevLon)) kinds.push(['house', houseOf]);
      for (const [kind, f] of kinds) {
        const before = f(prevLon), after = f(lon);
        let lo = prevT.getTime(), hi = t.getTime();
        for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (f(lonOf(A, body, new Date(mid))) === before) lo = mid; else hi = mid; }
        const at = new Date(hi);
        if (at < end) events.push({ date: at, kind, value: after, back: step(before, after) === 11 });
      }
      prevT = t; prevLon = lon;
    }
    events.sort((a, b) => a.date - b.date);
    return { body, start, events, hasHouses: hasH };
  });
}

// ---------- 本命解讀用的統計 ----------
export const ELEMENTS = ['火', '土', '風', '水'];
export const MODES = ['開創', '固定', '變動'];
export const elementOf = (lon) => ELEMENTS[signOf(lon) % 4];
export const modeOf = (lon) => MODES[signOf(lon) % 3];
const OUTER = ['Uranus', 'Neptune', 'Pluto'];
const ORB = { 合: 8, 對沖: 8, 四分: 7, 三分: 7, 六合: 5 };

/** 元素、模式、宮位的分布（十顆行星；沒有出生時間時不算月亮），以及容許度內的本命相位 */
export function natalSummary(n) {
  const counted = n.bodies.filter((b) => b.key !== 'Moon' || n.hasTime);
  const el = Object.fromEntries(ELEMENTS.map((e) => [e, counted.filter((b) => elementOf(b.lon) === e).length]));
  const mode = Object.fromEntries(MODES.map((m) => [m, counted.filter((b) => modeOf(b.lon) === m).length]));
  const houses = {};
  if (n.cusps) for (const b of counted) houses[b.house] = (houses[b.house] || 0) + 1;
  const pts = counted.map((b) => ({ key: b.key, lon: b.lon }));
  if (n.asc !== null) pts.push({ key: 'ASC', lon: n.asc }, { key: 'MC', lon: n.mc });
  const aspects = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const a = pts[i], b = pts[j];
    if (OUTER.includes(a.key) && OUTER.includes(b.key)) continue;
    if ((a.key === 'ASC' || a.key === 'MC') && (b.key === 'ASC' || b.key === 'MC')) continue;
    const d = Math.abs(wrap180(a.lon - b.lon));
    for (const asp of ASPECTS) {
      const orb = Math.abs(d - asp.a);
      if (orb <= ORB[asp.name]) { aspects.push({ a: a.key, b: b.key, name: asp.name, orb }); break; }
    }
  }
  aspects.sort((x, y) => x.orb - y.orb);
  return { el, mode, houses, aspects, total: counted.length };
}

/** 容許度，例如 2°10′ */
export const orbText = (o) => { const m = Math.round(o * 60); return `${Math.floor(m / 60)}°${String(m % 60).padStart(2, '0')}′`; };

/**
 * 未來一段時間（通常十年）的慢行星：每一次換星座、換宮（逆行退回也算），
 * 以及跟本命點形成精準相位的日期（逆行會來回經過，同一組相位常有一到三次）。
 * 每兩天取樣，再用二分法找出跨過界線或精準點的時刻。
 */
const DECADE_ASPECTS = { Jupiter: [0, 180], Saturn: [0, 90, 180], Uranus: [0, 90, 120, 180], Neptune: [0, 90, 120, 180], Pluto: [0, 90, 120, 180] };
// 人生週期：行運行星回到或對上自己出生時的位置
const CYCLE_ASPECTS = { Jupiter: [0], Saturn: [0, 90, 180], Uranus: [90, 180], Neptune: [90], Pluto: [90] };
const ASP_NAME = { 0: '合', 60: '六合', 90: '四分', 120: '三分', 180: '對沖' };
export function slowDecade(A, natal, from, to, bodies = ['Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']) {
  const hasH = !!natal?.cusps;
  const houseOf = (lon) => (hasH ? natal.house(lon) : null);
  const step = (a, b) => ((b - a + 12) % 12);
  const STEP = 2 * DAY;
  const bisect = (t0, t1, f) => { let lo = t0, hi = t1; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (f(mid)) hi = mid; else lo = mid; } return new Date(hi); };
  const out = { planets: [], aspects: [] };
  for (const body of bodies) {
    const ts = [], ls = [];
    for (let t = from.getTime(); t <= to.getTime() + STEP; t += STEP) { ts.push(t); ls.push(lonOf(A, body, new Date(t))); }
    const start = { sign: signOf(ls[0]), house: houseOf(ls[0]) };
    const events = [];
    for (let i = 1; i < ts.length; i++) {
      for (const [kind, f] of [['sign', signOf], ['house', houseOf]]) {
        if (kind === 'house' && !hasH) continue;
        const before = f(ls[i - 1]), after = f(ls[i]);
        if (before === after) continue;
        const at = bisect(ts[i - 1], ts[i], (m) => f(lonOf(A, body, new Date(m))) !== before);
        if (at >= from && at < to) events.push({ date: at, kind, value: after, back: step(before, after) === 11 });
      }
    }
    events.sort((a, b) => a.date - b.date);
    out.planets.push({ body, start, events });
    // 相位：本命點，以及這顆行星自己出生時的位置（人生週期）
    const targets = [...(natal?.points || []).map((p) => ({ key: p.key, lon: p.lon, angles: DECADE_ASPECTS[body] }))];
    const self = natal?.bodies?.find((b) => b.key === body);
    if (self) targets.push({ key: body, lon: self.lon, angles: CYCLE_ASPECTS[body], cycle: true });
    for (const tg of targets) {
      for (const a of tg.angles) {
        const offs = a === 0 || a === 180 ? [a] : [a, 360 - a];
        const passes = [];
        for (const o of offs) {
          const off = (l) => wrap180(l - tg.lon - o);
          for (let i = 1; i < ts.length; i++) {
            const x0 = off(ls[i - 1]), x1 = off(ls[i]);
            if (Math.sign(x0) === Math.sign(x1) || Math.abs(x0 - x1) > 20) continue;
            const at = bisect(ts[i - 1], ts[i], (m) => Math.sign(off(lonOf(A, body, new Date(m)))) === Math.sign(x1));
            if (at < from || at >= to) continue;
            const retro = wrap180(ls[i] - ls[i - 1]) < 0;
            passes.push({ date: at, retro });
          }
        }
        passes.sort((p, q) => p.date - q.date);
        // 一年半內連續的幾次精準算同一組
        let grp = null;
        for (const p of passes) {
          if (grp && p.date - grp.passes[grp.passes.length - 1].date < 550 * DAY) grp.passes.push(p);
          else { grp = { body, point: tg.key, angle: a, aspect: ASP_NAME[a], cycle: !!tg.cycle, passes: [p] }; out.aspects.push(grp); }
        }
      }
    }
  }
  out.aspects.sort((a, b) => a.passes[0].date - b.passes[0].date);
  return out;
}

/** 行運行星和某個本命位置形成某角度、精準的日期（逆行會來回經過，可能有一到三次） */
export function exactDates(A, body, targetLon, angle, from, to) {
  const STEP = 2 * DAY;
  const offs = angle === 0 || angle === 180 ? [angle] : [angle, 360 - angle];
  const out = [];
  let t0 = from.getTime(), l0 = lonOf(A, body, from);
  for (let t = t0 + STEP; t <= to.getTime() + STEP; t += STEP) {
    const l1 = lonOf(A, body, new Date(t));
    for (const o of offs) {
      const x0 = wrap180(l0 - targetLon - o), x1 = wrap180(l1 - targetLon - o);
      if (Math.sign(x0) === Math.sign(x1) || Math.abs(x0 - x1) > 20) continue;
      let lo = t0, hi = t;
      for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (Math.sign(wrap180(lonOf(A, body, new Date(mid)) - targetLon - o)) === Math.sign(x1)) hi = mid; else lo = mid; }
      const at = new Date(hi);
      if (at >= from && at < to) out.push({ date: at, retro: wrap180(l1 - l0) < 0 });
    }
    t0 = t; l0 = l1;
  }
  return out.sort((a, b) => a.date - b.date);
}
