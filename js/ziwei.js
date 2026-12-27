// 紫微斗數排盤：十四主星、六吉六煞、祿存天馬、亮度、四化、大限、流年、流月。
// 安星規則和亮度表依 iztro 2.7.1（MIT 授權，github.com/SylarLong/iztro，授權全文見 vendor/iztro-LICENSE.txt）的預設設定改寫，
// 曆法換算用我們已有的 lunar-javascript，跟八字共用。
// 宮位索引 0 = 寅宮，順時針 1 = 卯 … 11 = 丑。
import { loadLunar } from './bazi.js';
import { birthMoment, clockNote, sunNote } from './places.js';
export { loadLunar };

export const GANS = '甲乙丙丁戊己庚辛壬癸';
export const ZHIS = '子丑寅卯辰巳午未申酉戌亥';
export const zhiOf = (i) => ZHIS[(i + 2) % 12];
export const idxOfZhi = (z) => (ZHIS.indexOf(z) + 10) % 12;
const fix = (i, n = 12) => ((i % n) + n) % n;

// 十二宮，從命宮逆時針排
export const PALACES = ['命宮', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '交友', '官祿', '田宅', '福德', '父母'];
export const MAJORS = ['紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍'];
export const GOOD = ['左輔', '右弼', '文昌', '文曲', '天魁', '天鉞'];
export const BAD = ['擎羊', '陀羅', '火星', '鈴星', '地空', '地劫'];
export const HUA = ['祿', '權', '科', '忌'];

// 四化表（十天干，祿權科忌）
export const SIHUA = {
  甲: ['廉貞', '破軍', '武曲', '太陽'], 乙: ['天機', '天梁', '紫微', '太陰'], 丙: ['天同', '天機', '文昌', '廉貞'],
  丁: ['太陰', '天同', '天機', '巨門'], 戊: ['貪狼', '太陰', '右弼', '天機'], 己: ['武曲', '貪狼', '天梁', '文曲'],
  庚: ['太陽', '武曲', '太陰', '天同'], 辛: ['巨門', '太陽', '文曲', '文昌'], 壬: ['天梁', '紫微', '左輔', '武曲'],
  癸: ['破軍', '巨門', '太陰', '貪狼'],
};

// 亮度，依寅宮到丑宮。廟 旺 得 利 平 不 陷
const B = (s) => s.split('');
const BRIGHT = {
  紫微: B('旺旺得旺廟廟旺旺得旺平廟'), 天機: B('得旺利平廟陷得旺利平廟陷'), 太陽: B('旺廟旺旺旺得得平不陷陷不'),
  武曲: B('得利廟平旺廟得利廟平旺廟'), 天同: B('利平平廟陷不旺平平廟旺不'), 廉貞: B('廟平利陷平利廟平利陷平利'),
  天府: B('廟得廟得旺廟得旺廟得廟廟'), 太陰: B('旺陷陷陷不不利旺旺廟廟廟'), 貪狼: B('平利廟陷旺廟平利廟陷旺廟'),
  巨門: B('廟廟陷旺旺不廟廟陷旺旺不'), 天相: B('廟陷得得廟得廟陷得得廟廟'), 天梁: B('廟廟廟陷廟旺陷得廟陷廟旺'),
  七殺: B('廟旺廟平旺廟廟旺廟平旺廟'), 破軍: B('得陷旺平廟旺得陷旺平廟旺'),
  文昌: B('陷利得廟陷利得廟陷利得廟'), 文曲: B('平旺得廟陷旺得廟陷旺得廟'),
  火星: B('廟利陷得廟利陷得廟利陷得'), 鈴星: B('廟利陷得廟利陷得廟利陷得'),
  擎羊: ['', '陷', '廟', '', '陷', '廟', '', '陷', '廟', '', '陷', '廟'], 陀羅: ['陷', '', '廟', '陷', '', '廟', '陷', '', '廟', '陷', '', '廟'],
};
export const brightOf = (star, i) => BRIGHT[star]?.[i] || '';
/** 亮度分三級：high 廟旺、mid 得利平、low 不陷 */
export const brightLevel = (b) => (b === '廟' || b === '旺' ? 'high' : b === '不' || b === '陷' ? 'low' : b ? 'mid' : '');

const JU = { 2: '水二局', 3: '木三局', 4: '金四局', 5: '土五局', 6: '火六局' };
// 命主看命宮地支，身主看出生年支
const SOUL_STAR = { 子: '貪狼', 丑: '巨門', 寅: '祿存', 卯: '文曲', 辰: '廉貞', 巳: '武曲', 午: '破軍', 未: '武曲', 申: '廉貞', 酉: '文曲', 戌: '祿存', 亥: '巨門' };
const BODY_STAR = { 子: '火星', 丑: '天相', 寅: '天梁', 卯: '天同', 辰: '文昌', 巳: '天機', 午: '火星', 未: '天相', 申: '天梁', 酉: '天同', 戌: '文昌', 亥: '天機' };

/** 五虎遁：某年干的寅月（寅宮）天干 */
const tigerGan = (yearGan) => GANS[fix([2, 4, 6, 8, 0][GANS.indexOf(yearGan) % 5], 10)];
/** 寅宮起第 i 宮的天干 */
export const palaceGan = (yearGan, i) => GANS[fix(GANS.indexOf(tigerGan(yearGan)) + i, 10)];

/** 出生時間 HH:MM 轉時辰序（子 0 … 亥 11）。23 點後的晚子時算當天的子時。 */
export function hourIndex(time) {
  const [hh] = time.split(':').map(Number);
  return hh === 23 ? 0 : Math.floor((hh + 1) / 2);
}

/** 納音五行局 */
function juOf(gan, zhi) {
  const g = Math.floor(GANS.indexOf(gan) / 2) + 1;
  const z = Math.floor(fix(ZHIS.indexOf(zhi), 6) / 2) + 1;
  let i = g + z;
  while (i > 5) i -= 5;
  return [3, 4, 2, 6, 5][i - 1];
}

/** 紫微星的位置（依農曆日和局數） */
function ziweiIndex(day, ju) {
  let offset = -1, q, r;
  do { offset++; const d = day + offset; q = Math.floor(d / ju); r = d % ju; } while (r !== 0);
  q %= 12;
  let i = q - 1;
  i += offset % 2 === 0 ? offset : -offset;
  return fix(i);
}

const LU = { 甲: '寅', 乙: '卯', 丙: '巳', 戊: '巳', 丁: '午', 己: '午', 庚: '申', 辛: '酉', 壬: '亥', 癸: '子' };
const KUI = { 甲: ['丑', '未'], 戊: ['丑', '未'], 庚: ['丑', '未'], 乙: ['子', '申'], 己: ['子', '申'], 辛: ['午', '寅'], 丙: ['亥', '酉'], 丁: ['亥', '酉'], 壬: ['卯', '巳'], 癸: ['卯', '巳'] };
const MA = { 寅: '申', 午: '申', 戌: '申', 申: '寅', 子: '寅', 辰: '寅', 巳: '亥', 酉: '亥', 丑: '亥', 亥: '巳', 卯: '巳', 未: '巳' };
const HUOLING = { 寅: ['丑', '卯'], 午: ['丑', '卯'], 戌: ['丑', '卯'], 申: ['寅', '戌'], 子: ['寅', '戌'], 辰: ['寅', '戌'], 巳: ['卯', '戌'], 酉: ['卯', '戌'], 丑: ['卯', '戌'], 亥: ['酉', '戌'], 卯: ['酉', '戌'], 未: ['酉', '戌'] };

/** 農曆日期：{ year, month(1–12), leap, day, yearGan, yearZhi }，month 是實際月份（閏月照原月份標） */
export function lunarOf(lib, date) {
  const l = lib.Solar.fromYmd(date.getFullYear(), date.getMonth() + 1, date.getDate()).getLunar();
  const m = l.getMonth();
  return { year: l.getYear(), month: Math.abs(m), leap: m < 0, day: l.getDay(), yearGan: l.getYearGan(), yearZhi: l.getYearZhi() };
}
/** 閏月以十五日為界：十六日以後算下個月 */
export const effMonth = (lu) => (lu.leap && lu.day > 15 ? lu.month % 12 + 1 : lu.month);

/**
 * 本命盤。birth = { date: 'YYYY-MM-DD', time: 'HH:MM', gender }。沒有時間回傳 null。
 */
export function natalChart(lib, birth) {
  if (!birth?.date || !birth.time) return null;
  const { y, m: mo, d, hh } = birthMoment(birth).clock; // 日光節約期間用標準時間；選了真太陽時就用真太陽時
  const lu = lunarOf(lib, new Date(y, mo - 1, d));
  const hi = hourIndex(`${hh}:00`);
  const mIdx = effMonth(lu) - 1; // 寅宮起正月
  const soul = fix(mIdx - hi), body = fix(mIdx + hi);
  const yg = lu.yearGan, yz = lu.yearZhi;
  const soulGan = palaceGan(yg, soul);
  const ju = juOf(soulGan, zhiOf(soul));
  const zw = ziweiIndex(lu.day, ju), tf = fix(12 - zw);
  const palaces = [...Array(12)].map((_, i) => ({ idx: i, zhi: zhiOf(i), gan: palaceGan(yg, i), name: PALACES[fix(soul - i)], stars: [] }));
  const hua = SIHUA[yg];
  const put = (i, name, kind) => palaces[fix(i)].stars.push({ name, kind, bright: brightOf(name, fix(i)), hua: HUA[hua.indexOf(name)] || '' });
  [0, 1, null, 3, 4, 5, null, null, 8].forEach((o, k) => { if (o !== null) put(zw - o, ['紫微', '天機', '', '太陽', '武曲', '天同', '', '', '廉貞'][k], 'major'); });
  [0, 1, 2, 3, 4, 5, 6, null, null, null, 10].forEach((o, k) => { if (o !== null) put(tf + o, ['天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '', '', '', '破軍'][k], 'major'); });
  const ZI = (z) => idxOfZhi(z);
  put(ZI('辰') + mIdx, '左輔', 'good'); put(ZI('戌') - mIdx, '右弼', 'good');
  put(ZI('戌') - hi, '文昌', 'good'); put(ZI('辰') + hi, '文曲', 'good');
  put(ZI(KUI[yg][0]), '天魁', 'good'); put(ZI(KUI[yg][1]), '天鉞', 'good');
  const lu0 = ZI(LU[yg]);
  put(lu0, '祿存', 'lucun'); put(lu0 + 1, '擎羊', 'bad'); put(lu0 - 1, '陀羅', 'bad');
  put(ZI(MA[yz]), '天馬', 'ma');
  put(ZI(HUOLING[yz][0]) + hi, '火星', 'bad'); put(ZI(HUOLING[yz][1]) + hi, '鈴星', 'bad');
  put(ZI('亥') - hi, '地空', 'bad'); put(ZI('亥') + hi, '地劫', 'bad');
  // 大限：陽男陰女順行，陰男陽女逆行；起運歲數 = 局數（虛歲）
  const yangYear = ZHIS.indexOf(yz) % 2 === 0;
  const g = birth.gender;
  const forward = g ? (g === '男') === yangYear : null;
  if (g) {
    for (let k = 0; k < 12; k++) {
      const i = forward ? fix(soul + k) : fix(soul - k);
      palaces[i].decadal = { from: ju + 10 * k, to: ju + 10 * k + 9, gan: palaces[i].gan, zhi: palaces[i].zhi };
    }
  }
  const natalHua = Object.fromEntries(HUA.map((h, k) => [h, hua[k]]));
  return {
    birth, notes: [clockNote(birth), sunNote(birth)].filter(Boolean), lunar: lu, hour: hi, hourZhi: ZHIS[hi], yearGz: yg + yz, soul, body, palaces, ju, juName: JU[ju],
    soulStar: SOUL_STAR[zhiOf(soul)], bodyStar: BODY_STAR[yz], gender: g || '', forward, natalHua,
    yinyang: g ? (yangYear ? '陽' : '陰') + g : '',
  };
}

/** 某顆星在哪一宮（索引），找不到回傳 -1 */
export function starAt(chart, name) {
  for (const p of chart.palaces) if (p.stars.some((s) => s.name === name)) return p.idx;
  return -1;
}
export const majorsOf = (p) => p.stars.filter((s) => s.kind === 'major');
export const opposite = (i) => fix(i + 6);
/** 三方四正：本宮、對宮、兩個三合宮 */
export const sanfang = (i) => [i, fix(i + 4), fix(i + 8), fix(i + 6)];

/** 一組四化（天干）落在本命哪一宮：[{ hua, star, idx }] */
export function huaPlaces(chart, gan) {
  return SIHUA[gan].map((star, k) => ({ hua: HUA[k], star, idx: starAt(chart, star) }));
}

/** 某個日期的運限：虛歲、大限（或童限）、流年、流月 */
export function horoscope(chart, lib, date) {
  const lu = lunarOf(lib, date);
  const age = lu.year - chart.lunar.year + 1;
  let decadal = null;
  const dp = chart.palaces.find((p) => p.decadal && age >= p.decadal.from && age <= p.decadal.to);
  if (dp) decadal = { idx: dp.idx, gan: dp.gan, zhi: dp.zhi, from: dp.decadal.from, to: dp.decadal.to };
  else if (chart.gender && age >= 1 && age < chart.ju) {
    // 童限：一命二財三疾厄，四歲夫妻五福德，六歲官祿
    const name = ['命宮', '財帛', '疾厄', '夫妻', '福德', '官祿'][age - 1];
    const p = chart.palaces.find((x) => x.name === name);
    if (p) decadal = { idx: p.idx, gan: p.gan, zhi: p.zhi, childhood: true };
  }
  const yIdx = idxOfZhi(lu.yearZhi);
  const bm = effMonth(chart.lunar), m = effMonth(lu);
  const mIdx = fix(yIdx - bm + chart.hour + m);
  const mGan = palaceGan(lu.yearGan, m - 1);
  return {
    age, lunar: lu, decadal,
    yearly: { gan: lu.yearGan, zhi: lu.yearZhi, gz: lu.yearGan + lu.yearZhi, idx: yIdx },
    monthly: { gan: mGan, zhi: zhiOf(m - 1), gz: mGan + zhiOf(m - 1), idx: mIdx, month: m },
  };
}

const jdDate = (lib, jd) => { const s = lib.Solar.fromJulianDay(jd); return new Date(s.getYear(), s.getMonth() - 1, s.getDay()); };
/**
 * 某個農曆年的 12 段流月（閏月以十五日為界拆給前後兩個月），加上隔年正月初一。
 * 回傳 [{ year, month, yearGz, start, end, leapPart }]
 */
export function monthsOfLunarYear(lib, ly) {
  const ms = lib.LunarYear.fromYear(ly).getMonthsInYear();
  const next = lib.LunarYear.fromYear(ly + 1).getMonthsInYear()[0];
  const out = [];
  const lu0 = lib.Lunar.fromYmd(ly, 1, 1);
  const yearGz = lu0.getYearGan() + lu0.getYearZhi();
  for (const m of ms) {
    const start = jdDate(lib, m.getFirstJulianDay());
    if (m.isLeap()) {
      // 閏月：前十五天屬上個月，十六日起屬下個月
      const split = jdDate(lib, m.getFirstJulianDay() + 15);
      out[out.length - 1].leapPart = { start, split };
      out[out.length - 1].end = split;
      out.push({ year: ly, month: Math.abs(m.getMonth()) % 12 + 1, yearGz, start: split, fromLeap: Math.abs(m.getMonth()) });
      continue;
    }
    if (out.length && out[out.length - 1].month === m.getMonth()) { out[out.length - 1].lunarStart = start; continue; }
    if (out.length) out[out.length - 1].end = start;
    out.push({ year: ly, month: m.getMonth(), yearGz, start, lunarStart: start });
  }
  out[out.length - 1].end = jdDate(lib, next.getFirstJulianDay());
  return out;
}

/** 某個西曆日期屬於哪個農曆年（正月初一換年） */
export const lunarYearOf = (lib, date) => lunarOf(lib, date).year;

const DN = '一二三四五六七八九十';
/** 農曆日：初一、十五、廿三、三十 */
export const dayName = (d) => (d <= 10 ? '初' + DN[d - 1] : d < 20 ? '十' + DN[d - 11] : d === 20 ? '二十' : d < 30 ? '廿' + DN[d - 21] : '三十');
export const MONTH_NAME = ['', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
