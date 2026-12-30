// 運勢分頁
//   #/fortune                         總覽：上方切換星座／八字／紫微；本命、流年、流月三層
//   #/fortune/natal/(astro|bazi|ziwei) 本命解讀
//   #/fortune/year/(astro|bazi|ziwei)/年 某一年（流年）的頁面，可以往前往後翻
//   #/fortune/month/(astro|bazi|ziwei)/日期 某個月（流月）的頁面，可以往前往後翻
import { allEntries } from '../db.js';
import { h, fill, openSheet, confirmSheet, toast, ymd } from '../util.js';
import { getBirth, setBirth, loadSystem, resetSystems, LEVEL_TABLE, getHouseSystem, setHouseSystem, zwHuaParas, signed } from '../systems.js';
import { climateOf, element, zhiElement, wangShuai, godWeights, GROUP, groupElement, judgeOf, dayunAt, HIDE, whyText, favIntro, edgeText, natalRelations, shenshaZhi, tenGod as tenGodRaw } from '../bazi.js';
import { signName, degMin, HOUSE_SYSTEMS, SIGNS, signOf, ZH, natalSummary, orbText, ELEMENTS, MODES, elementOf } from '../astro.js';
import { PLACES } from '../places.js';
import { natalCats, dignity, houseParas, aspectParas } from '../astro-natcat.js';
import { dots, yearBars, periodBody, summaryBox, zwMonthList, huaLabel, catBlocks, scoreBars, lifeBars } from './period-sheet.js';
import * as Z from '../ziwei.js';
import { ziweiGrid, pn } from './ziwei-chart.js';
import { go, back } from '../nav.js';

const SYS_KEY = 'tarot-fortune-sys';
const getSys = () => { const v = localStorage.getItem(SYS_KEY); return v === 'bazi' || v === 'ziwei' ? v : 'astro'; };
const NAME = { astro: '星座', bazi: '八字', ziwei: '紫微' };

const natalCache = {};
const natalTexts = (id) => {
  if (!natalCache[id]) natalCache[id] = fetch(`data/natal-${id}.json`).then((r) => r.json()).catch((e) => { delete natalCache[id]; throw e; });
  return natalCache[id];
};

const monthPath = (id, p) => `/fortune/month/${id}/${ymd(new Date(p.start.getTime() + 2 * 86400000))}`;
const para = (t) => h('div', { class: 'small', style: { lineHeight: 1.75 } }, t);
const muted = (t) => h('div', { class: 'muted small', style: { lineHeight: 1.6 } }, t);

export const _gloss = { baziGlossary: (c, t) => baziGlossary(c, t), zwGlossary: (c, t) => zwGlossary(c, t) };
export async function render(root, params, path) {
  if (path.startsWith('/fortune/natal/')) return natalPage(root, params[0]);
  if (path.startsWith('/fortune/decade/')) return decadePage(root, params[0], Number(params[1]));
  if (path.startsWith('/fortune/month/')) return monthPage(root, params[0], params[1]);
  if (path.startsWith('/fortune/year/')) return yearPage(root, params[0], Number(params[1]));
  return overview(root);
}

function navbar(title, right = null) {
  return h('div', { class: 'navbar' }, h('button', { class: 'nb', onclick: () => back('/fortune') }, '‹ 運勢'), h('div', { class: 'title' }, title),
    right ? h('button', { class: 'nb right', onclick: right.onclick }, right.label) : h('span', { class: 'nb' }));
}

async function loadAll(id) {
  const [birth, sys, entries] = await Promise.all([getBirth(), loadSystem(id), allEntries()]);
  return { birth, sys, entries };
}

function failed(page) {
  fill(page, h('div', { class: 'empty' }, '曆法或天文資料讀不到，請確認網路後重新整理。'));
}

// 某個時間點屬於哪一年：八字以立春換年（丑月在隔年 1 月，仍屬前一年）
function yearOf(id, sys, date) {
  if (id === 'ziwei') return sys.periodAt(date).raw.year;
  if (id !== 'bazi') return date.getFullYear();
  const p = sys.periodAt(date);
  return p.raw.gz[1] === '丑' ? p.start.getFullYear() - 1 : p.start.getFullYear();
}

// ---------------- 總覽 ----------------
async function overview(root) {
  const page = h('div', {}, h('p', { class: 'center muted' }, '計算中…'));
  const seg = h('div', { class: 'seg', role: 'tablist', style: { marginTop: '4px' } });
  root.append(h('div', { class: 'topbar' }, h('h1', {}, '運勢')), seg,
    h('p', { class: 'muted small', style: { margin: '8px 4px 0', lineHeight: 1.6 } }, '三套是各自獨立的算法，說法不同很正常。第一次看，建議從星座的本命開始，再挑一套固定看就好。'), page);

  const drawSeg = () => fill(seg, ...['astro', 'bazi', 'ziwei'].map((id) => h('button', {
    class: getSys() === id ? 'on' : '', role: 'tab', 'aria-selected': String(getSys() === id),
    onclick: () => { if (getSys() !== id) { localStorage.setItem(SYS_KEY, id); drawSeg(); draw(); } },
  }, NAME[id])));
  drawSeg();

  async function draw() {
    const id = getSys();
    let birth, sys, entries, t;
    try {
      ({ birth, sys, entries } = await loadAll(id));
      t = await natalTexts(id);
    } catch (err) { failed(page); return; }
    if (getSys() !== id) return;
    const now = new Date();
    const parts = [birthRow(birth, draw)];

    // 1 本命
    parts.push(secTitle('本命', ({ astro: '出生時的星盤', bazi: '出生時的四柱', ziwei: '出生時的命盤' })[id]));
    if (id === 'ziwei' && !sys.chart) {
      // 紫微沒有時辰排不出盤：只放說明和填寫按鈕，流年、流月都不顯示
      parts.push(h('div', { class: 'panel stack' }, para(sys.texts.noTime), h('button', { class: 'btn primary block', onclick: () => editBirth(draw) }, birth?.date ? '填出生時間' : '設定生日和時間')),
        h('div', { class: 'list', style: { marginTop: '18px' } }, h('button', { class: 'item', onclick: () => rulesSheet(sys, t) }, h('span', {}, '怎麼算的'), h('span', { class: 'chev' }, '›'))));
      fill(page, ...parts);
      return;
    } else if (!sys.chart) {
      parts.push(h('div', { class: 'panel stack' },
        para('填出生日期就能排出星盤和八字，看本命解讀，流年、流月也會有參考等級。時間和地點選填，填越多算得越完整。生日只存在這支手機。'),
        h('button', { class: 'btn primary block', onclick: () => editBirth(draw) }, '設定生日')));
    } else {
      if (id !== 'astro') parts.push(h('div', { class: 'list', style: { marginBottom: '8px' } },
        h('button', { class: 'item', onclick: () => (id === 'bazi' ? openGlossary(sys.chart, t) : openZwGlossary(sys.chart, t)) },
          h('div', {}, h('div', {}, `${NAME[id]}名詞`), h('div', { class: 'muted small' }, id === 'bazi' ? '日主、十神、喜用、忌神是什麼，先看這裡' : '十二宮、主星、四化、大限是什麼，先看這裡')), h('span', { class: 'chev' }, '›'))));
      const card = id === 'astro' ? astroNatalCard(sys.chart, t) : id === 'bazi' ? baziNatalCard(sys.chart, t, sys.texts) : ziweiNatalCard(sys.chart, t);
      card.append(moreBtn('看完整本命', ({ astro: '行星、相位、六類', bazi: '喜忌、格局、四柱、六類', ziwei: '十二宮、生年四化、六類' })[id], () => go(`/fortune/natal/${id}`)));
      parts.push(card);
    }

    const once = onceOnPage();
    if (sys.chart) parts.push(...decadeSection(id, sys, t, draw, once));

    // 3 流年：今年的等級、重點、12 個月長條；內文和六類在流年頁
    const thisYear = yearOf(id, sys, now);
    const yr = sys.year(thisYear);
    const yearHead = secTitle('流年', '今年');
    parts.push(yearHead, secCard({
      head: cardHead(yr.title, yr.sub),
      level: yr.level, levelNote: id === 'bazi' ? '流年' : id === 'astro' ? '今年慢行星' : '',
      summary: once(yr.summary),
      body: sys.noScore ? [] : [yearBars(yr.periods, entries, yr.barLabel, (p) => go(monthPath(id, p))),
        muted(`點長條看那個月，往上加分、往下扣分${yr.periods.some((p) => p.score !== undefined) ? '' : '（設定生日後才有）'}；底下是月份和那段時間抽牌的則數。`)],
      more: ['看完整流年', sys.noScore ? '十二個月、六類' : '六類', () => go(`/fortune/year/${id}/${thisYear}`)],
    }));

    // 4 流月：本月的等級和重點
    const cur = sys.periodAt(now);
    const cd = sys.detail(cur);
    const monthHead = secTitle('流月', '本月');
    parts.push(monthHead, secCard({
      head: cardHead(cur.title, id === 'astro' ? cur.sub : cur.range),
      level: cur.level,
      badge: !cur.level && cur.badge ? huaLabel(cur) : null,
      summary: once(cd.summary),
      more: ['看完整流月', '六類、這個月的紀錄', () => go(monthPath(id, cur))],
    }),
      h('div', { class: 'list', style: { marginTop: '18px' } },
        h('button', { class: 'item', onclick: () => rulesSheet(sys, t) }, h('span', {}, '怎麼算的'), h('span', { class: 'chev' }, '›'))),
      h('p', { class: 'muted small', style: { margin: '10px 4px 24px' } }, `${sys.noScore ? '解讀' : '等級'}是固定規則算出來的參考，不是準確預測。要在日記的月曆、年度上顯示運勢，可以用日記右上角的按鈕。`));
    fill(page, ...parts);
    runPendingJump();
  }
  await draw();
}

function secTitle(t, sub) {
  return h('div', { class: 'section-title', style: { display: 'flex', alignItems: 'baseline', gap: '10px' } },
    h('span', { style: { color: 'var(--primary)', fontSize: '15px' } }, t), sub ? h('span', { class: 'muted small' }, sub) : null);
}

/** 運勢頁幾張卡的重點放在一起看：同一句建議前面寫過，後面就不再寫 */
function onceOnPage() {
  const said = new Set();
  // 整句一樣就拿掉；只有「壓力在…」「比較順的是…」這種分句一樣，改成「壓力也在…」，因為那是這段時間自己的情況
  return (txt) => txt && txt.split(/(?<=[。！])/).filter((x) => { const k = x.trim(); if (k.length < 10) return true; if (said.has(k)) return false; said.add(k); return true; })
    .map((x) => x.split(/(?<=；)/).map((c) => { const k = c.replace(/[；。！]$/, ''); if (k.length < 8) return c; const hit = said.has('§' + k); said.add('§' + k); return hit ? c.replace(/^([^「」，]{1,8}?)(在|是)「/, '$1也$2「') : c; }).join('')).join('');
}
/** 卡片最上面的標題：跟本命卡同一種字 */
const cardHead = (title, sub) => h('div', {}, h('div', { class: 'serif', style: { fontSize: '17px', color: 'var(--teal)' } }, title), sub ? h('div', { class: 'muted small' }, sub) : null);
/** 卡片最下面的「看完整…」：每一段同一個位置、同一種樣子 */
const moreBtn = (label, sub, onclick) => h('button', { class: 'more-btn', onclick },
  h('span', {}, h('span', { class: 'lab' }, label), sub ? h('span', { class: 'muted small' }, sub) : null), h('span', { class: 'chev', 'aria-hidden': 'true' }, '›'));
/** 運勢頁每一段的卡片：標題、等級（有計分才有）、重點、圖或表，最下面「看完整…」 */
function secCard({ head, level, levelNote, badge, summary, body = [], more }) {
  return h('div', { class: 'panel stack', style: { gap: '10px' } },
    head || null,
    level ? h('div', { class: 'row' }, dots(level), h('strong', {}, level.name), levelNote ? h('span', { class: 'muted small' }, levelNote) : null) : null,
    badge || null,
    summary ? summaryBox(summary) : null,
    ...body,
    more ? moreBtn(...more) : null);
}

function birthRow(birth, redraw) {
  if (!birth?.date) return null;
  const text = '出生 ' + birth.date.replaceAll('-', '/') + (birth.time ? ' ' + birth.time : '・時間不詳') + (birth.time && birth.place ? '・' + birth.place.name : '') + (birth.gender ? '・' + birth.gender : '') + (birth.trueSolar && birth.time && birth.place ? '・真太陽時' : '');
  return h('div', { class: 'list', style: { marginTop: '10px' } },
    h('button', { class: 'item', onclick: () => editBirth(redraw) },
      h('span', { class: 'muted small' }, text), h('span', { class: 'spacer' }), h('span', { class: 'small', style: { color: 'var(--primary)' } }, '修改'), h('span', { class: 'chev' }, '›')));
}

function bars(list) {
  const max = Math.max(...list.map((d) => d.v), 1);
  return h('div', { class: `bz-dist${list[0]?.lab ? ' wide' : ''}` }, ...list.map((d) => h('div', { class: 'bz-bar' },
    h('span', { class: 'lab el-' + d.el }, d.lab || d.el),
    h('span', { class: 'track' }, h('i', { class: 'bg-' + d.el, style: { width: `${(d.v / max) * 100}%` } })),
    h('span', { class: 'num' }, String(d.v)))));
}

function bigThree(n) {
  const sun = n.bodies[0], moon = n.bodies[1];
  return [`太陽${signName(sun.lon)}`, n.hasTime ? `月亮${signName(moon.lon)}` : null, n.asc !== null ? `上升${signName(n.asc)}` : null].filter(Boolean).join('・');
}

/** 星盤上方的一句白話：太陽星座說你是什麼樣的人 */
function astroLead(n, t) {
  const sn = SIGNS[signOf(n.bodies[0].lon)];
  const txt = t.sign.Sun[sn].split('。')[0];
  return `太陽星座看的是你的核心個性。你的太陽在${sn}座：${txt}。`;
}

function astroNatalCard(n, t) {
  const s = natalSummary(n);
  const topHouse = Object.entries(s.houses).sort((a, b) => b[1] - a[1])[0];
  return h('div', { class: 'panel stack', style: { gap: '10px' } },
    h('div', { class: 'serif', style: { fontSize: '17px', color: 'var(--teal)' } }, bigThree(n)),
    para(astroLead(n, t)),
    h('div', { class: 'muted small' }, `元素分布（${s.total} 顆行星${n.hasTime ? '' : '，沒有出生時間不算月亮'}）`),
    bars(ELEMENTS.map((e) => ({ el: e, v: s.el[e] }))),
    para('模式：' + MODES.map((m) => `${m} ${s.mode[m]}`).join('・')),
    topHouse ? para(`行星最多的宮位：第 ${topHouse[0]} 宮（${topHouse[1]} 顆）`) : null,
    n.system ? muted(`宮位：${HOUSE_SYSTEMS.find(([k]) => k === n.system)[1]}`) : null,
    ...n.notes.map((x) => h('div', { class: 'warn' }, x)));
}

function pillarGrid(c) {
  return h('div', { class: 'bz-table gloss-skip', style: { gridTemplateColumns: `repeat(${c.pillars.length}, 1fr)` } },
    ...c.pillars.map((p) => h('div', { class: 'bz-cell head' }, p.name)),
    ...c.pillars.map((p) => h('div', { class: 'bz-cell big' }, h('span', { class: 'el-' + element(p.gan) }, p.gan))),
    ...c.pillars.map((p) => h('div', { class: 'bz-cell big' }, h('span', { class: 'el-' + zhiElement(p.zhi) }, p.zhi))));
}

const STRENGTH = { strong: '身強', weak: '身弱', balanced: '中和' };
function favChips(c) {
  return c.fav.length ? h('div', { class: 'chips' },
    ...c.fav.map((g) => h('span', { class: 'chip fav' }, '喜 ' + g)),
    ...c.unfav.map((g) => h('span', { class: 'chip unfav' }, '忌 ' + g))) : null;
}

const tagJ = (c, god) => ({ fav: '（喜用）', unfav: '（忌神）', mid: '' })[judgeOf(c, god)];
const GANS = '甲乙丙丁戊己庚辛壬癸', ZHIS = '子丑寅卯辰巳午未申酉戌亥';
const yearGzOf = (y) => GANS[(y - 4 + 6000) % 10] + ZHIS[(y - 4 + 6000) % 12];
const GANHE5 = ['甲己', '乙庚', '丙辛', '丁壬', '戊癸'];
/** 從某年起，下一次流年干支跟命盤某一柱完全一樣（伏吟） */
function nextFuyin(c, from) {
  for (let y = from; y < from + 61; y++) { const gz = yearGzOf(y); const p = c.pillars.find((x) => x.gan + x.zhi === gz); if (p) return { y, gz, p }; }
  return null;
}
/** 調候：沒有用到調候時也說清楚為什麼 */
function tiaohouLine(c) {
  if (c.special || c.tiaohou) return null;
  const mz = c.pillars[1].zhi;
  const cl = climateOf(mz, c.dist.map((d) => d.v)), need = cl && [cl.el, cl.need === 1 ? '偏寒' : '偏熱'];
  if (!cl) return `你生在${mz}月，季節不算太冷或太熱，不需要特別調候。`;
  if (!cl.on) return `你生在${mz}月，剛入${cl.need === 1 ? '冬' : '夏'}，命盤裡${cl.side}佔 ${cl.pct}%，沒有到六成，不算明顯${need[1]}，不需要特別調候。`;
  const v = c.dist.find((d) => d.el === need[0])?.v || 0;
  return `你生在${mz}月，季節${need[1]}，傳統上要${need[0]}來調候；你的命盤${need[0]}有 ${Math.round(v * 10) / 10} 份，已經夠了，不用另外補。`;
}
const POS_NAME = { year: '年干', month: '月干', time: '時干' };
const fillT = (x, o) => Object.entries(o).reduce((a, [k, v]) => a.replaceAll(`{${k}}`, v), x);
/** 格局段落：取格、順逆、成敗、跟喜用的關係 */
function gejuParas(c, t) {
  const G = c.gejuA, F = t.gejuFull, mz = c.pillars[1].zhi;
  const out = [];
  if (c.special) out.push(`你的命盤符合${c.geju}的條件，喜忌跟著${c.geju}走，不另外看調候（見上面「${c.geju}、喜用和忌神」）。`);
  out.push(fillT(F.how[G.how], { mz, hide: G.hide.join('、'), gan: G.base.gan, gan0: G.hide[0], god: G.base.god, pos: G.base.at ? POS_NAME[G.base.at.key] : '', name: G.name, luTail: F.luTail[G.base.god] || '' })
);
  if (!c.special) out.push(`${G.name}的特質：${t.geju[G.name]}`);
  const lst = (a) => a.join('、');
  if (G.base.god === '劫財') out.push(fillT(F.ren, { name: G.name }));
  else if (G.kind === 'lu') out.push(G.use ? fillT(F.luUse.some, { use: G.use, po: G.po.length ? lst(G.po) : '把它剋掉的十神' }) : F.luUse.none);
  else out.push(fillT(G.base.god === '偏印' && G.kind === 'shun' ? F.kind.yin : F.kind[G.kind], { god: G.base.god, xiang: lst(G.xiang), po: lst(G.po) }));
  const okT = G.ok.map((x) => F.okExpl[x] || x), badT = G.bad.map((x) => F.badExpl[x] || x);
  let st = '';
  if (okT.length) st += `你的命盤${okT.join('；')}。`;
  if (G.status === 'po') st += `不過${badT.join('；')}。${F.status.po}`;
  else if (G.status === 'save') st += `不過${G.save.map(([b]) => F.badExpl[b] || b).join('；')}。${fillT(F.status.save, { rescue: G.save.map(([, r]) => r).join('，') })}`;
  else st += okT.length ? F.status.cheng : F.status.plain;
  out.push(st);
  for (const k of G.care) out.push(F.care[k]);
  // 格局要的十神跟喜用的關係
  const grp = (x) => (GROUP[x] || x);
  const xs = [...new Set(G.xiang)];
  const fv = xs.filter((x) => c.fav.includes(grp(x))), uf = xs.filter((x) => c.unfav.includes(grp(x)));
  if (!c.special && c.fav.length) {
    const k = fv.length && uf.length ? 'mixed' : uf.length ? 'unfav' : fv.length === xs.length ? 'fav' : fv.length ? 'mixed' : 'mid';
    out.push(fillT(F.fav[k], { x: lst(xs), f: lst(fv), u: lst(uf) }));
  }
  if (c.special) out.push(fillT(F.special, { geju: c.geju }));
  const ch = congHuaLine(c); if (ch) out.push(ch);
  return out;
}
/** 不是從格、化格時，說明為什麼 */
function congHuaLine(c) {
  if (c.special?.kind === 'hua') return '化格的條件優先，符合化格就不再看從格，也不照身強身弱看喜忌。';
  if (c.special) return `日主${c.dm}沒有符合化格的條件，所以看從格，不照身強身弱看喜忌。`;
  const he = c.pillars.filter((p) => p.key === 'month' || p.key === 'time').find((p) => GANHE5.some((x) => x.includes(p.gan) && x.includes(c.dm) && p.gan !== c.dm));
  const hua = he ? `日主${c.dm}和${he.key === 'month' ? '月干' : '時干'}${he.gan}五合，但沒有達到化格的其他條件（化出的五行要當令、日主沒有根），所以不算化格。` : '';
  return `${hua || `日主${c.dm}沒有跟月干、時干五合，所以不是化格；`}日主${c.strength === 'weak' ? '雖然偏弱，但' : ''}沒有弱到要「從」別人，也沒有強到整盤都是幫身的字，所以不是從格，喜忌${c.strength === 'balanced' ? '照格局看' : '照身強身弱看'}${c.tiaohou ? '，再加上調候' : ''}。`;
}

/** 八字名詞說明：一般解釋，加上這張命盤的情況 */
function baziGlossary(c, t) {
  const g = godWeights(c);
  const top = Object.entries(g.w).sort((a, b) => b[1] - a[1])[0][0];
  const total = c.dist.reduce((s, d) => s + d.v, 0);
  const most = [...c.dist].sort((a, b) => b.v - a.v)[0], least = [...c.dist].sort((a, b) => a.v - b.v)[0];
  const mz = c.pillars[1].zhi;
  const sgd = c.birth?.gender;
  const mine = {
    spouse: sgd === '男' || sgd === '女' ? `你是${sgd}命，配偶星看${sgd === '女' ? '官殺（正官、七殺）' : '財（正財、偏財）'}。` : '你沒填性別，配偶星這一項不看。',
    pillars: `你的四柱：${c.pillars.map((p) => `${p.name} ${p.gan}${p.zhi}`).join('、')}。`,
    wuxing: `你的命盤${most.el}最多（${Math.round(most.v / total * 100)}%），${least.el}最少（${Math.round(least.v / total * 100)}%）。`,
    dm: `你的日主是${c.dm}，屬${c.dmElement}。`,
    shishen: `你的命盤裡${top}最多。`,
    ws: `你的月令是${mz}，對${c.dm}${c.dmElement}來說是「${wangShuai(c.dm, mz)}」。`,
    strength: c.special ? `你的命盤是${c.geju}，幫日主的字佔 ${Math.round(c.ratio * 100)}%，不照身強身弱看喜忌。` : `你的命盤是${STRENGTH[c.strength]}，幫日主的字佔 ${Math.round(c.ratio * 100)}%。`,
    fav: c.fav.length ? `你的喜用是${c.fav.join('、')}${c.unfav.length ? `，忌神是${c.unfav.join('、')}` : '，沒有特別的忌神'}。` : '你的命盤是中和，不分喜忌。',
    daybranch: `你的日支（夫妻宮）是${c.pillars[2].zhi}。`,
    geju: c.special ? `你的命盤符合${c.geju}的條件。` : `你的月令${c.pillars[1].zhi}用${c.gejuA.base.gan}取格，對日主是${c.gejuGod}，所以是${c.geju}。`,
    tougan: (() => { const ga = c.gejuA, mz = c.pillars[1].zhi; const tou = ga.how === 'tou0' || ga.how === 'touOther'; return `你的月令${mz}藏${HIDE[mz].join('、')}，${tou ? `${ga.base.gan}透出在${POS_NAME[ga.base.at?.key] || '天干'}，用它取格` : ga.how === 'lu' ? `本氣${HIDE[mz][0]}跟日主同五行，直接取${ga.name}` : '沒有透出天干，用本氣取格'}，所以是${ga.name}${c.special ? `；不過整張命盤符合${c.geju}的條件，喜忌照${c.geju}看` : ''}。`; })(),
    chengpo: `你的${c.gejuA.name}${({ cheng: '成格', save: '破格但有救應', po: '破格', plain: '沒有明顯的成格或破格條件' })[c.gejuA.status]}${(() => { const ga = c.gejuA; const r = ga.status === 'po' ? ga.bad : ga.status === 'save' ? ga.save.map((x) => `${x[0]}，有${x[1]}救`) : ga.status === 'cheng' ? ga.ok : []; return r.length ? `：${r.join('；')}` : ''; })()}。`,
    xiangshen: `你的${c.gejuA.name}是${({ shun: '順用', ni: '逆用', lu: '建祿、月刃類' })[c.gejuA.kind]}的格${c.gejuA.xiang?.length ? `，相神是${c.gejuA.xiang.join('、')}` : ''}。`,
    cong: c.special && c.special.kind !== 'hua' ? `你的命盤是${c.geju}。` : `你的命盤不是從格，喜忌${c.strength === 'balanced' ? '照格局看' : '照身強身弱看'}。`,
    hua: c.special?.kind === 'hua' ? `你的命盤是${c.geju}。` : '你的命盤不是化格。',
    sanhe: (() => { const r = natalRelations(c).filter((x) => x.kind === 'sanhe' || x.kind === 'banhe'); return r.length ? `你的命盤有${r.map((x) => `${x.ps.map((p) => p.zhi).join('')}${x.kind === 'sanhe' ? '三合' : '半合'}${x.el}`).join('、')}。` : '你的命盤四柱之間沒有三合或半合。'; })(),
    xinghai: (() => { const r = natalRelations(c).filter((x) => x.kind === 'xing' || x.kind === 'hai'); return r.length ? `你的命盤有${r.map((x) => `${x.a.zhi}${x.b.zhi}${x.kind === 'xing' ? '相刑' : '相害'}`).join('、')}。` : '你的命盤四柱之間沒有刑、害。'; })(),
    shensha: (() => { const st = Object.entries(shenshaZhi(c)).map(([k, zs]) => [k, c.pillars.filter((p) => zs.includes(p.zhi)).map((p) => p.name)]).filter(([, ps]) => ps.length); return st.length ? `你的命盤有${st.map(([k, ps]) => `${k}（${ps.join('、')}）`).join('、')}。` : '你的命盤沒有這幾顆常見神煞。'; })(),
    tiaohou: c.tiaohou ? `你生在${mz}月，命盤裡${c.tiaohou.el}不到一份，需要${c.tiaohou.el}調候，屬${c.tiaohou.el}的${c.tiaohou.group}${c.tiaohou.soft ? '不算忌神，但也不算喜用' : '算喜用'}。` : c.special ? `你的命盤是${c.geju}，喜忌跟著格局走，不另外看調候。` : `你生在${mz}月，不用特別調候。`,
    dayun: c.dayun ? `你的大運${c.dayun.forward ? '順排' : '逆排'}，每十年在 ${c.dayun.startMonth}/${c.dayun.startDay} 前後換運。` : '你還沒填性別，所以沒有排大運。',
    chonghe: (() => { const r = natalRelations(c).filter((x) => x.kind === 'chong' || x.kind === 'he'); return r.length ? `你的命盤有${r.map((x) => `${x.a.zhi}${x.b.zhi}${x.kind === 'chong' ? '相沖' : '六合'}`).join('、')}。` : '你的命盤四柱之間沒有相沖或六合；流年、流月的地支跟你的四柱沖合時，會寫在那一年、那個月裡。'; })(),
    fuyin: (() => { const f = nextFuyin(c, new Date().getFullYear()); return f ? `你的下一次流年伏吟在 ${f.y} 年（${f.gz}，跟你的${f.p.name}一樣）。` : null; })(),
    taisui: (() => { const y = new Date().getFullYear(), gz = yearGzOf(y), cz = ZHIS[(ZHIS.indexOf(gz[1]) + 6) % 12]; return `${y} 年是${gz}年，太歲是${gz[1]}，${cz}月沖太歲。`; })(),
    hide: `你的月支${mz}本氣是${HIDE[mz][0]}，日支${c.pillars[2].zhi}本氣是${HIDE[c.pillars[2].zhi][0]}。`,
  };
  return t.glossary.map((e) => ({ ...e, mine: mine[e.key] }));
}

// ---------------- 名詞 ----------------
let pendingJump = null;
/** 名詞清單：每個名詞有一般解釋、這張命盤的情況，和「看分析裡的這一段」 */
const FIRST_TERMS = { bazi: ['dm', 'shishen', 'strength', 'fav', 'dayun'], ziwei: ['soul', 'chart', 'major', 'sihua', 'decadal'] };
function termSheet(id, title, entries, extra = () => null) {
  const first = FIRST_TERMS[id].map((k) => entries.find((e) => e.key === k));
  const rest = entries.filter((e) => !first.includes(e));
  openSheet((close) => {
    const group = (list) => h('div', { class: 'panel stack', style: { gap: '4px' } }, ...list.map((e) => h('details', { class: 'gloss' },
      h('summary', {}, e.term),
      h('div', { class: 'stack', style: { gap: '6px', paddingTop: '6px' } },
        para(e.text), extra(e),
        e.mine ? h('div', { class: 'small', style: { color: 'var(--teal)', lineHeight: 1.6 } }, e.mine) : null,
        e.jump ? h('button', { class: 'linkbtn small', onclick: () => { close(); jumpTo(id, e); } }, '看分析 ›') : null))));
    const head = (x) => h('div', { class: 'section-title', style: { margin: '6px 4px 0' } }, x);
    return h('div', { class: 'stack' },
    h('h3', { class: 'serif' }, title),
    muted('點名詞展開說明。標色的字是你命盤的情況；點「看分析」會跳到分析裡寫這件事的段落。'),
    head('先懂這五個就夠'), group(first),
    head('想深入再看'), group(rest),
    h('button', { class: 'btn block', onclick: close }, '關閉'));
  }, { full: true });
}
/** 找分析裡第一個符合的段落（跳過命盤表格） */
function findText(root, re) {
  for (const el of root.querySelectorAll('*')) {
    if (el.closest('.gloss-skip')) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (own && re.test(own)) return el;
  }
  return null;
}
function flash(el) {
  for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1800);
}
async function jumpTo(id, e) {
  const re = new RegExp(e.jump);
  const el = findText(document.getElementById('view'), re);
  if (el) { flash(el); return; }
  const target = e.where === 'overview' ? '/fortune' : e.where === 'year' ? `/fortune/year/${id}/${yearOf(id, await loadSystem(id), new Date())}` : `/fortune/natal/${id}`;
  if (location.hash.replace(/^#/, '') === target) { toast('這一頁沒有寫到，可以看流年或流月。'); return; }
  pendingJump = re;
  if (e.where === 'overview') localStorage.setItem(SYS_KEY, id);
  go(target);
}
function runPendingJump() {
  if (!pendingJump) return;
  const re = pendingJump; pendingJump = null;
  setTimeout(() => { const el = findText(document.getElementById('view'), re); if (el) flash(el); }, 80);
}

function openGlossary(c, t) {
  termSheet('bazi', '八字名詞', baziGlossary(c, t), (e) => h('div', { class: 'stack', style: { gap: '6px' } },
    ...(e.groups || []).map(([k, gods, txt]) => para(`${k}（${gods}）：${txt}`)),
    e.key === 'shishen' ? h('div', { class: 'stack', style: { gap: '2px' } }, ...Object.entries(t.tenGod).map(([k, v]) => h('div', { class: 'small muted', style: { lineHeight: 1.6 } }, `${k}：${v}`))) : null));
}

/** 命盤上方的一段白話：日主是什麼樣的人，身強身弱代表什麼 */
function baziLead(c, t) {
  const el = `${c.dm}${c.dmElement}`;
  const who = `你的日主（代表你自己）是${el}，${t.dayMaster[c.dm].replace(el, '')}`;
  const kind = c.special ? { hua: `你的命盤屬於${c.special.name}，整體順著${c.special.el}走，順勢而為最順。`, congWeak: `你的命盤屬於${c.special.name}，力量集中在一邊，順著走比硬撐好。`, congStrong: `你的命盤屬於${c.special.name}，幾乎整盤都在幫你，順著這股力量走最順。` }[c.special.kind]
    : { weak: '你屬於身弱，意思是命盤裡幫你的力量偏少，跟身體好壞無關。有人幫、有資源可靠的時候比較順。', strong: '你屬於身強，意思是命盤裡自己的力量足，跟身體好壞無關。有事情可以發揮、有責任可以扛的時候比較順。', balanced: '你屬於中和，意思是命盤裡幫你和消耗你的力量差不多，沒有特別偏一邊。' }[c.strength];
  return who + kind;
}
/** 命盤上方的一句白話：命宮的主星說你是什麼樣的人 */
function ziweiLead(c, t) {
  const p = c.palaces[c.soul], own = Z.majorsOf(p);
  const ms = own.length ? own : Z.majorsOf(c.palaces[Z.opposite(c.soul)]);
  const head = '命宮看的是你的個性和做事方式。';
  if (!ms.length) return `${head}你的命宮沒有主星，主要看同宮的其他星。`;
  const key = [...ms].sort((a, b) => Z.MAJORS.indexOf(a.name) - Z.MAJORS.indexOf(b.name)).map((x) => x.name).join('');
  const txt = (ms.length === 2 ? t.pair[key].replace(/^\S{2}和\S{2}同宮，/, '') : t.star[key].at['命宮']).split('。')[0].replace(/^[^，]*星，/, '');
  const names = ms.map((x) => x.name).join('和');
  return `${head}你的命宮${own.length ? `有${names}` : `沒有主星，借對面的${names}來看`}：${txt}。`;
}

function baziNatalCard(c, t, pt) {
  return h('div', { class: 'panel stack', style: { gap: '10px' } },
    h('div', { class: 'serif', style: { fontSize: '17px', color: 'var(--teal)' } }, `日主${c.dm}${c.dmElement}・${c.special ? c.geju : `${STRENGTH[c.strength]}・${c.geju}`}`),
    para(baziLead(c, t)),
    pillarGrid(c),
    h('div', { class: 'muted small' }, '五行分布'),
    bars(c.dist),
    favChips(c),
    ...c.notes.map((x) => h('div', { class: 'warn' }, x)));
}

const levelLine = (lv) => { const [a, b] = lv.map((l) => l.min); return `有利（${a} 以上）、略有利（${b} 以上）、持平（−${b} 到 ${b} 之間）、略費力（−${b} 以下）、費力（−${a} 以下）`; };
function rulesSheet(sys, t) {
  openSheet((close) => h('div', { class: 'stack' },
    h('h3', { class: 'serif' }, `${sys.name}・怎麼算的`),
    h('div', { class: 'panel small', style: { lineHeight: 1.8 } }, h('ul', { style: { paddingLeft: '1.2em', margin: 0 } }, ...sys.rules.map((r) => h('li', {}, r)))),
    t.source ? muted(t.source) : null,
    ...(sys.noScore ? [] : (sys.levelTables || [['', LEVEL_TABLE]]).map(([k, lv]) => muted(`${k}等級：${levelLine(lv)}。`))),
    sys.noScore ? null : muted('這是固定規則算出來的參考，不是準確預測。'),
    h('button', { class: 'btn block', onclick: close }, '關閉')), { full: true });
}

// ---------------- 十年：八字大運、紫微大限、星座十年行運 ----------------
const DEC_NAME = { bazi: '大運', ziwei: '大限', astro: '十年行運' };
/** 運勢頁的十年：目前這十年的重點和總圖，按鈕進十年頁 */
function decadeSection(id, sys, t, redraw, once = (x) => x) {
  const ft = sys.texts;
  const out = [secTitle(DEC_NAME[id], id === 'astro' ? '未來十年' : '目前這十年')];
  if (id === 'astro') {
    const d = sys.decade(), yNow = new Date().getFullYear();
    out.push(secCard({
      head: cardHead(`${d.title}`, d.sub),
      summary: once(d.summary),
      body: [scoreBars(d.years.map((yr) => ({ ...yr, m: String(yr.y), cur: yr.y === yNow, aria: `${yr.y} 年，${yr.level.name}${yr.y === yNow ? '，今年' : ''}` })), (yr) => openYear('astro', yr.y), { label: '未來十年每一年的參考分數' }),
        muted(ft.decBarsHint)],
      more: ['看完整十年行運', '慢行星時間表、六類', () => go('/fortune/decade/astro/0')],
    }));
    return out;
  }
  const rows = sys.decades();
  if (!rows) {
    out.push(h('div', { class: 'panel stack' }, muted(id === 'bazi' ? ft.dyIntro : ft.decIntro), para(id === 'bazi' ? ft.dyNone : ft.noGender), h('button', { class: 'btn primary block', onclick: () => editBirth(redraw) }, '填性別')));
    return out;
  }
  const r = rows.find((x) => x.current) || rows[0];
  const d = sys.decade(r.k);
  out.push(secCard({
    head: cardHead(r.current ? d.title : `${d.title}（還沒${id === 'bazi' ? '起運' : '起限'}）`, d.sub),
    summary: once(d.summary),
    body: id === 'bazi' ? [h('div', { class: 'cat-head' }, h('strong', {}, '一生總圖')), muted(ft.lifeIntro), lifeBars(rows, (x) => go(`/fortune/decade/bazi/${x.k}`)), muted(ft.lifeHint)]
      : [h('div', { class: 'cat-head' }, h('strong', {}, '一生大限一覽')), muted(ft.lifeIntro), zwDecadeTable(rows, (x) => go(`/fortune/decade/ziwei/${x.k}`))],
    more: [`看完整${DEC_NAME[id]}`, id === 'bazi' ? '這十年的流年、六類' : '大限命盤、這十年的流年、六類', () => go(`/fortune/decade/${id}/${r.k}`)],
  }));
  return out;
}

/** 十年頁最下面：大運、大限怎麼排（一生都一樣，所以放在這裡） */
function decadeHow(id, sys) {
  const c = sys.chart, ft = sys.texts;
  const lines = id === 'bazi'
    ? [ft.dyIntro, `你的大運${c.dayun.forward ? '順排' : '逆排'}，${c.dayun.list[0].startYear} 年（虛歲 ${c.dayun.list[0].startAge}）起運，每十年在 ${c.dayun.startMonth}/${c.dayun.startDay} 前後換運。`,
      c.dayun.list[0].startAge > 1 ? ft.dyBefore.replace('{y}', c.dayun.list[0].startYear).replace('{a}', c.dayun.list[0].startAge).replace('{gz}', c.pillars[1].gan + c.pillars[1].zhi) : null]
    : [ft.decIntro, `你是${c.yinyang}，大限${c.forward ? '順時針' : '逆時針'}走，${c.ju} 歲起限，每宮十年（虛歲）。`];
  return block(`${DEC_NAME[id]}怎麼排`, ...lines.filter(Boolean).map((x, i) => (i ? para(x) : muted(x))));
}

async function decadePage(root, id, k) {
  const page = h('div', {}, h('p', { class: 'center muted' }, '計算中…'));
  let glossFn = null;
  const nav = navbar(DEC_NAME[id], id !== 'astro' ? { label: '名詞', onclick: () => glossFn && glossFn() } : null);
  root.append(nav, page);
  let sys, t;
  try { [{ sys }, t] = await Promise.all([loadAll(id), natalTexts(id)]); } catch (err) { failed(page); return; }
  if (!sys.chart) { fill(page, h('div', { class: 'empty' }, '還沒有出生資料。')); return; }
  if (id !== 'astro') glossFn = () => (id === 'ziwei' ? openZwGlossary(sys.chart, t) : openGlossary(sys.chart, t));
  if (id === 'astro') { fill(page, ...astroDecade(sys.decade(), sys.texts)); return; }
  const rows = sys.decades();
  if (!rows || !rows[k]) { fill(page, h('div', { class: 'empty' }, '找不到這一段。')); return; }
  const d = sys.decade(k);
  nav.querySelector('.title').textContent = `${NAME[id]}・${d.title}`;
  const openYr = (yr) => openYear(id, yr.y);
  const yNow = yearOf(id, sys, new Date());
  fill(page,
    h('div', { class: 'cal-head' },
      h('button', { class: 'arrow', 'aria-label': '上一步', disabled: k <= 0 || null, onclick: () => k > 0 && go(`/fortune/decade/${id}/${k - 1}`, { replace: true }) }, '‹'),
      h('div', { class: 'title center', style: { cursor: 'default' } }, d.title, h('div', { class: 'muted small' }, d.sub)),
      h('button', { class: 'arrow', 'aria-label': '下一步', disabled: k >= rows.length - 1 || null, onclick: () => k < rows.length - 1 && go(`/fortune/decade/${id}/${k + 1}`, { replace: true }) }, '›')),
    h('div', { class: 'panel stack', style: { gap: '10px' } },
      rows[k].current ? h('span', { class: 'badge', style: { alignSelf: 'flex-start' } }, '目前這一段') : null,
      summaryBox(d.summary, d.basis, d.summaryMore || [], d.summaryFold || []),
      ...(id === 'bazi' ? [h('div', { class: 'stack', style: { gap: '6px' } },
        h('div', { class: 'cat-head' }, h('span', { class: 'cat-name' }, '這十年的流年')),
        scoreBars(d.years.map((yr) => ({ ...yr, m: String(yr.y), n: yr.gz, nGray: true, cur: yr.y === yNow,
          aria: `${yr.y} ${yr.gz}年，${yr.level.name}${yr.y === yNow ? '，今年' : ''}` })), openYr, { label: '這十年每一年的參考分數' }),
        muted(sys.texts.decBarsHint))] : []),
      d.view ? h('div', { class: 'gloss-skip' }, ziweiGrid(sys.chart, { decIdx: d.view.decIdx, flow: d.view })) : null,
      d.view ? h('div', { class: 'muted small gloss-skip' }, '淡綠底是這一段的大限命宮，框起來的「限祿」「限忌」是大限四化；淡紅底是本命命宮。') : null,
      ...d.paras.map((x) => para(x)),
      ...catBlocks(d)),
    ...(id === 'bazi' ? [] : [h('div', { class: 'section-title', style: { color: 'var(--primary)', fontSize: '15px' } }, '這十年的流年'),
      h('div', { class: 'panel', style: { padding: '8px 10px' } }, zwYears(d.years, yNow, openYr)), muted(sys.texts.decYearsHint)]),
    ...decadeHow(id, sys),
    h('div', { style: { height: '24px' } }));
}

function openYear(id, y) { go(`/fortune/year/${id}/${y}`); }

/** 紫微：十年一覽，每年流年化祿、化忌落在本命哪一宮、算哪一類 */
function zwYears(years, yNow, onPick) {
  const cell = (k, x) => h('span', { class: `c ${k === '祿' ? 'lu' : 'ji'}` }, `${k} ${x.cat}`, h('small', {}, `${x.star}・${x.pal}`));
  return h('div', { class: 'zw-years' },
    h('div', { class: 'head' }, h('span', {}, '年份'), h('span', {}, '化祿（順）'), h('span', {}, '化忌（要留意）')),
    ...years.map((yr) => h('button', { class: yr.y === yNow ? 'cur' : '', onclick: () => onPick(yr), 'aria-label': `${yr.y} ${yr.gz}年，化祿在${yr.lu.pal}（${yr.lu.cat}），化忌在${yr.ji.pal}（${yr.ji.cat}）` },
      h('span', { class: 'y' }, `${yr.y}`, h('small', {}, `${yr.gz}${yr.y === yNow ? '・今年' : ''}`)), cell('祿', yr.lu), cell('忌', yr.ji))));
}

/** 紫微：一生每個大限一列，寫大限化祿、化忌落在本命哪一宮、算哪一類 */
function zwDecadeTable(rows, onPick) {
  const cell = (k, x) => h('span', { class: `c ${k === '祿' ? 'lu' : 'ji'}` }, `${k} ${x.cat}`, h('small', {}, `${x.star}・${x.pal}`));
  return h('div', { class: 'zw-years dec' },
    h('div', { class: 'head' }, h('span', {}, '大限'), h('span', {}, '化祿（順）'), h('span', {}, '化忌（要留意）')),
    ...rows.map((r) => h('button', { class: r.current ? 'cur' : '', onclick: () => onPick(r), 'aria-label': `${r.title}，${r.ages}，${r.years}${r.current ? '，目前' : ''}，化祿在${r.lu.pal}（${r.lu.cat}），化忌在${r.ji.pal}（${r.ji.cat}）` },
      h('span', { class: 'y' }, r.title.replace('大限', ''), h('small', {}, `${r.ages}${r.current ? '・目前' : ''}`), h('small', {}, r.years)), cell('祿', r.lu), cell('忌', r.ji))));
}

/** 流年頁的慢行星：每顆一句代表什麼，換座換宮的日期收在「看時間表」 */
function slowTable(planets) {
  return [h('div', { class: 'section-title', style: { margin: '4px 0 0', color: 'var(--primary)' } }, '慢行星走到哪裡'),
    ...planets.flatMap((p) => [h('div', { style: { borderTop: '1px solid var(--divider)' } }),
      item(h('strong', {}, p.name), muted(p.intro),
        h('details', { class: 'tl' }, h('summary', {}, `看時間表（${p.lines.length} 筆）`), h('div', { class: 'stack', style: { gap: '6px', paddingTop: '4px' } }, ...p.lines.map((x) => para(x)))))])];
}

function astroDecade(d, t) {
  const out = [h('div', { class: 'cal-head' }, h('span', {}), h('div', { class: 'title center', style: { cursor: 'default' } }, d.title, h('div', { class: 'muted small' }, d.sub)), h('span', {}))];
  out.push(h('div', { class: 'panel stack', style: { gap: '8px' } }, summaryBox(d.summary, d.basis, d.summaryMore || [], d.summaryFold || []), ...d.intro.map((x, i) => (i ? muted(x) : para(x)))));
  const yNow = new Date().getFullYear();
  out.push(...block('每年的起伏',
    scoreBars(d.years.map((yr) => ({ ...yr, m: String(yr.y), cur: yr.y === yNow, aria: `${yr.y} 年，${yr.level.name}${yr.y === yNow ? '，今年' : ''}` })), (yr) => openYear('astro', yr.y), { label: '未來十年每一年的參考分數' }),
    muted(t.decBarsHint)));
  out.push(...block('慢行星走到哪裡', muted('點「看時間表」展開每顆行星換星座、換宮位的日期。'), ...d.planets.flatMap((p) => [h('div', { style: { borderTop: '1px solid var(--divider)' } }),
    item(h('strong', {}, p.name), muted(p.intro),
      h('details', { class: 'tl' }, h('summary', {}, `看時間表（${p.lines.length} 筆）`), h('div', { class: 'stack', style: { gap: '6px', paddingTop: '4px' } }, ...p.lines.map((x) => para(x)))))])));
  out.push(...block('六類行運', muted('依你本命的點和宮位分成六類，每類先寫結論和建議，點「時間與依據」看是哪顆行星、哪一天。'), ...catBlocks(d)));
  out.push(h('div', { style: { height: '24px' } }));
  return out;
}

// ---------------- 本命解讀 ----------------
async function natalPage(root, id) {
  const page = h('div', {}, h('p', { class: 'center muted' }, '計算中…'));
  let glossFn = null;
  root.append(navbar(`${NAME[id]}本命解讀`, id !== 'astro' ? { label: '名詞', onclick: () => glossFn && glossFn() } : null), page);
  async function draw() {
    let sys, t;
    try { [{ sys }, t] = await Promise.all([loadAll(id), natalTexts(id)]); } catch (err) { failed(page); return; }
    if (!sys.chart) {
      fill(page, h('div', { class: 'panel stack', style: { marginTop: '12px' } }, para(id === 'ziwei' ? sys.texts.noTime : '還沒有出生資料。'), h('button', { class: 'btn primary block', onclick: () => editBirth(draw) }, id === 'ziwei' ? '填出生資料' : '設定生日')));
      return;
    }
    glossFn = () => (id === 'ziwei' ? openZwGlossary(sys.chart, t) : openGlossary(sys.chart, t));
    fill(page, ...foldable(id, id === 'astro' ? astroNatal(sys.chart, t, draw, sys.texts) : id === 'bazi' ? baziNatal(sys.chart, t, sys) : ziweiNatal(sys.chart, t, sys)));
    runPendingJump();
  }
  await draw();
}

function block(title, ...children) {
  return [h('div', { class: 'section-title', style: { color: 'var(--primary)', fontSize: '15px' } }, title), h('div', { class: 'panel stack', style: { gap: '12px' } }, ...children)];
}

/** 本命頁很長：每一段可以收合，第一段預設展開；展開過的回到這一頁時維持展開 */
const opened = new Set();
function foldable(id, nodes) {
  const out = [];
  let n = 0;
  for (let i = 0; i < nodes.length; i++) {
    const t = nodes[i];
    if (!t?.classList?.contains('section-title')) { out.push(t); continue; }
    const key = `${id}:${t.textContent}`;
    const d = h('details', { class: 'fold' }, h('summary', {}, h('span', {}, t.textContent)), nodes[++i]);
    if (!n++ || opened.has(key) || (id === 'bazi' && n === 2)) d.open = true;
    d.addEventListener('toggle', () => { if (d.open) opened.add(key); else opened.delete(key); sync(); });
    out.push(d);
  }
  const all = out.filter((x) => x?.classList?.contains('fold'));
  const btn = h('button', { class: 'linkbtn', onclick: () => { const open = all.some((d) => !d.open); for (const d of all) d.open = open; } });
  const sync = () => { btn.textContent = all.some((d) => !d.open) ? '全部展開' : '全部收合'; };
  sync();
  return [h('div', { class: 'fold-bar' }, btn), ...out];
}

function item(head, ...lines) {
  return h('div', { class: 'stack', style: { gap: '4px' } }, head, ...lines.filter(Boolean));
}

/** 一顆行星的落座和落宮寫成一段：星座說特質，宮位說用在哪裡、怎麼表現（依星座的元素），
 *  再補入廟、入旺、落陷、失勢和逆行在生活裡的意思（術語第一次出現時說明） */
let rulerSaid = false; // 「守護」第一次出現時說明
const glossSaid = new Set();
function natalPlanetText(t, b) {
  let sign = t.sign[b.key][SIGNS[signOf(b.lon)]];
  if (!rulerSaid && sign.includes('在自己守護的星座')) { sign = sign.replace('在自己守護的星座', '在自己守護的星座' + t.rulerNote); rulerSaid = true; }
  let out = b.house ? `${sign}落在第 ${b.house} 宮，${t.houseEl[b.key][b.house][elementOf(b.lon)]}` : sign;
  const d = dignity(b.key, b.lon);
  // 落座句已經寫了守護的，不再重複
  if (d && t.planetDig[b.key] && !/守護/.test(sign)) {
    let g = glossSaid.has(d) ? '' : t.digGloss[d];
    if (g && d === 'dom' && !rulerSaid) { g += t.rulerNote; rulerSaid = true; }
    glossSaid.add(d);
    out += `${b.zh}在${SIGNS[signOf(b.lon)]}座是${t.digTerm[d]}${g}，所以${t.planetDig[b.key][d === 'dom' || d === 'exa' ? 'strong' : 'weak']}。`;
  }
  if (b.retro && t.retroText[b.key]) {
    const g = glossSaid.has('retro') ? '' : t.retroGloss; glossSaid.add('retro');
    out += `出生時${b.zh}逆行${g}，${t.retroText[b.key]}。`;
  }
  return out;
}

// 現代守護星，依牡羊座到雙魚座

function astroNatal(n, t, redraw, at) {
  rulerSaid = false; glossSaid.clear();
  const out = [];
  const pos = (lon) => `${signName(lon)} ${degMin(lon)}`;
  if (n.notes.length) out.push(h('div', { class: 'stack', style: { gap: '6px', marginTop: '12px' } }, ...n.notes.map((x) => h('div', { class: 'warn' }, x))));

  // 三大星座與天頂
  const sun = n.bodies[0], moon = n.bodies[1];
  const sg = (k, lon) => t.sign[k][SIGNS[signOf(lon)]];
  out.push(...block('三大星座與天頂',
    item(h('strong', {}, `太陽　${pos(sun.lon)}${sun.house ? `・第 ${sun.house} 宮` : ''}`), muted(t.planetIntro.Sun), para(natalPlanetText(t, sun))),
    n.hasTime ? item(h('strong', {}, `月亮　${pos(moon.lon)}${moon.house ? `・第 ${moon.house} 宮` : ''}`), muted(t.planetIntro.Moon), para(natalPlanetText(t, moon))) : muted('沒有出生時間，月亮星座不確定，這裡不解讀。'),
    n.asc !== null ? item(h('strong', {}, `上升　${pos(n.asc)}`), muted(t.planetIntro.ASC.replace(/^上升：/, '')), para(sg('ASC', n.asc))) : muted('沒有出生時間和地點，算不出上升和天頂。'),
    n.mc !== null ? item(h('strong', {}, `天頂　${pos(n.mc)}`), muted(t.planetIntro.MC.replace(/^天頂：/, '')), para(sg('MC', n.mc))) : null));

  // 行星
  out.push(...block('其他行星落座與落宮',
    ...n.bodies.filter((b) => b.key !== 'Sun' && b.key !== 'Moon').map((b) => {
      const approx = b.key === 'Moon' && !n.hasTime;
      const head = h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } },
        h('strong', {}, b.zh), h('span', {}, pos(b.lon) + (approx ? '（大概）' : '')),
        b.house ? h('span', { class: 'muted small' }, `第 ${b.house} 宮`) : null,
        b.retro ? h('span', { class: 'badge' }, '逆行') : null);
      if (approx) return item(head, muted('沒有出生時間，月亮位置只是大概。'));
      return item(head, muted(t.planetIntro[b.key]), para(natalPlanetText(t, b)));
    })));

  // 宮位：每一宮一段，宮頭星座、宮裡的行星、宮主星落在哪
  const seg = n.cusps ? h('div', { class: 'seg', role: 'tablist' }, ...HOUSE_SYSTEMS.map(([k, name]) => h('button', {
    class: getHouseSystem() === k ? 'on' : '', role: 'tab', 'aria-selected': String(getHouseSystem() === k),
    onclick: () => { if (getHouseSystem() !== k) { setHouseSystem(k); redraw(); } },
  }, name))) : null;
  out.push(...block('宮位', ...(n.cusps ? [seg,
    seg && n.system !== getHouseSystem() ? muted(`目前用${HOUSE_SYSTEMS.find(([k]) => k === n.system)[1]}。`) : null,
    muted(t.houses.intro), ...houseParas(n, t).map(({ n: hn, cusp, inside, text }) => item(
      h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } },
        h('strong', {}, `第 ${hn} 宮`), h('span', {}, `宮頭 ${pos(cusp)}`),
        h('span', { class: 'small', style: { color: inside.length ? 'var(--teal)' : 'var(--muted)' } }, inside.length ? inside.join('、') : t.houses.empty)),
      muted(t.houseIntro[hn]), para(text)))] : [muted(t.houses.noHouse)])));

  // 元素與模式
  const s = natalSummary(n);
  const hi = (obj) => { const max = Math.max(...Object.values(obj)); return Object.keys(obj).filter((k) => obj[k] === max && max >= 4); };
  const lo = (obj) => Object.keys(obj).filter((k) => obj[k] <= 1);
  const elLines = [...hi(s.el).map((e) => t.element[e].high), ...lo(s.el).map((e) => t.element[e].low)];
  const modeLines = [...hi(s.mode).map((m) => t.mode[m].high), ...lo(s.mode).map((m) => t.mode[m].low)];
  out.push(...block('元素與模式',
    muted(t.modeIntro),
    bars(ELEMENTS.map((e) => ({ el: e, v: s.el[e] }))),
    para('模式：' + MODES.map((m) => `${m} ${s.mode[m]}`).join('・')),
    ...elLines.map((x) => para(x)), ...modeLines.map((x) => para(x)),
    !elLines.length && !modeLines.length ? muted('元素和模式分布平均，沒有特別多或特別少的。') : null,
    muted(`算 ${s.total} 顆行星：最多的那一類有 4 顆以上算多，1 顆以下算少。`)));

  // 相位
  const asp = s.aspects.slice(0, 10);
  out.push(...block('主要相位',
    muted(t.aspectIntro),
    ...aspectParas(asp, t).map(({ a, text }) => item(
      h('div', { class: 'row', style: { gap: '6px' } }, h('strong', {}, `${ZH[a.a]} ${a.name} ${ZH[a.b]}`), h('span', { class: 'muted small' }, `差 ${orbText(a.orb)}`)),
      para(text))),
    !asp.length ? muted('容許度內沒有主要相位。') : null));

  // 六類：綜合整張星盤
  const cats = natalCats(n, t, at);
  out.push(...block('六類',
    muted(t.nc.intro),
    n.cusps ? null : muted(t.nc.noHouse),
    ...cats.flatMap((c) => catBlocks({ cats: [c] }))));
  out.push(h('div', { style: { height: '24px' } }));
  return out;
}
const loveTails = (T) => h('div', { class: 'stack', style: { gap: '2px' } },
  h('div', { class: 'cat-who small' }, h('span', { class: 'who' }, '單身'), h('span', {}, T.s)),
  h('div', { class: 'cat-who small' }, h('span', { class: 'who' }, '有伴'), h('span', {}, T.p)));

// 兩句講同一件事（家裡、工作、關係、晚年）時，第二句不再重複主語，接成一句
const SAME_ROOT = /^(在親密關係裡|在關係裡|家裡或祖上|家裡|工作上|工作|中晚年|晚年)/;
const ROOT_OF = (x) => (x.match(SAME_ROOT)?.[1] || '').replace(/^在親密/, '在').replace(/或祖上$/, '').replace(/^中/, '').replace(/上$/, '');
function joinSame(a, b) {
  const ra = ROOT_OF(a), rb = ROOT_OF(b);
  if (!ra || ra !== rb) return a + b;
  return a.replace(/。$/, '；') + '同時' + b.replace(SAME_ROOT, '');
}
/** 八字本命的六類：看各組十神透出、藏支或沒有，感情另看配偶星、日支和桃花 */
function baziNatalCats(c, t) {
  const T = t.cat;
  const POSN = { year: '年干', month: '月干', time: '時干' };
  const others = c.pillars.filter((p) => p.key !== 'day');
  const stateOf = (grp) => {
    const tou = others.filter((p) => GROUP[p.ganGod] === grp);
    const hide = c.pillars.filter((p) => GROUP[tenGodOf(c, HIDE[p.zhi][0])] === grp);
    if (tou.length) return { k: 'tou', gods: [...new Set(tou.map((p) => p.ganGod))].join('、'), pos: tou.map((p) => POSN[p.key]).join('、') };
    if (hide.length) return { k: 'hide', gods: [...new Set(hide.map((p) => tenGodOf(c, HIDE[p.zhi][0])))].join('、') };
    const faint = c.pillars.flatMap((p) => HIDE[p.zhi].slice(1)).filter((g) => GROUP[tenGodOf(c, g)] === grp);
    if (faint.length) return { k: 'faint', gods: [...new Set(faint.map((g) => tenGodOf(c, g)))].join('、') };
    return { k: 'none' };
  };
  const jOf = (grp) => (c.fav.includes(grp) ? 'fav' : c.unfav.includes(grp) ? 'unfav' : 'mid');
  // 藏在地支但份量是全盤最多的一組，照「明顯」來寫，免得跟十神的份量說法相反
  const gw = godWeights(c).w, top = Object.entries(gw).sort((a, b) => b[1] - a[1])[0][0];
  const line = (grp) => {
    const st = stateOf(grp);
    const strong = st.k === 'hide' && grp === top;
    const head = T.state[strong ? 'hideStrong' : st.k].replace('{gods}', st.gods || '').replace('{pos}', st.pos || '').replace('{grp}', grp);
    return `${head}：${T.grp[grp][strong ? 'tou' : st.k]}${st.k === 'none' || st.k === 'faint' ? '。' : T.judge[jOf(grp)].replace('{grp}', grp)}`;
  };
  const tone = { 感情: 0, 工作: 0, 財務: 0, 人際: 0, 健康: 0, 自我: 0 }, toneN = { ...tone };
  const pr = Object.fromEntries(Object.keys(tone).map((k) => [k, []])), nr = Object.fromEntries(Object.keys(tone).map((k) => [k, []]));
  const up = (cat, n, why) => { if (n > 0) { tone[cat] += n; if (why) pr[cat].push(why); } else { toneN[cat] += n; if (why) nr[cat].push(why); } };
  const tj = (cat, j, g) => { const R = g && T.why[g]; if (j === 'fav') up(cat, 1, R?.fav); if (j === 'unfav') up(cat, -1, R?.unfav); };
  const POSZ = { year: '年支', month: '月支', day: '日支', time: '時支' };
  const ss = shenshaZhi(c), whereOf = (star) => c.pillars.filter((p) => (ss[star] || []).includes(p.zhi)).map((p) => `${POSZ[p.key]}（${p.zhi}）`).join('、');
  // 格局的條件寫成「名稱（意思）」：格局那一區已經有整句，這裡不重抄
  const gx = (k) => { const ok = t.gejuFull.okExpl[k]; if (ok) { const [n, ...r] = ok.split('，'); return r.length ? `${n}（${r.join('，')}）` : n; } const bd = t.gejuFull.badExpl[k]; return bd ? `${bd.split('：')[0]}（${bd.split('：').slice(1).join('：')}）` : ''; };
  const money = (k) => /財/.test(k);
  const cats = Object.fromEntries(['感情', '工作', '財務', '人際', '健康', '自我'].map((k) => [k, { key: k, by: T.by[k], paras: [] }]));
  // 感情
  const gd = c.birth?.gender;
  const L = cats['感情'];
  if (gd === '男' || gd === '女') {
    const sg = gd === '女' ? '官殺' : '財';
    const st = stateOf(sg);
    L.paras.push(T.spouseState[st.k].replace('{spouse}', T.spouse[gd]).replace('{where}', st.pos || '').replace('{gods}', st.gods || '') + (st.k === 'none' || st.k === 'faint' ? '' : T.spouseJudge[jOf(sg)]));
    Object.assign(L, { single: T.spouseTail[st.k].s, partner: T.spouseTail[st.k].p });
  } else Object.assign(L, { by: T.byNoGender, single: T.noGenderTail.s, partner: T.noGenderTail.p });
  if (c.hasTime || c.pillars[2]) { const d = c.pillars[2]; L.paras.push(T.day.replace('{zhi}', d.zhi).replace('{main}', HIDE[d.zhi][0]).replace('{god}', tenGodOf(c, HIDE[d.zhi][0]))); }
  const peach = (shenshaZhi(c)['桃花'] || []);
  const pp = c.pillars.filter((p) => peach.includes(p.zhi));
  if (pp.length) L.paras.push(T.peach.replace('{where}', pp.map((p) => `${p.name}（${p.zhi}）`).join('、')));
  if (!(gd === '男' || gd === '女')) L.paras.push(T.noGender);
  // 感情：日支被沖合刑害、在三合裡；女命食傷重又見官殺
  const day = c.pillars[2];
  if (c.hasTime || day) for (const r of natalRelations(c).filter((x) => x.a === day || x.b === day || x.ps?.includes(day))) {
    const o = r.a === day ? r.b : r.a, j = r.group ? jOf(r.group) : 'mid';
    const tx = T.dayRel[r.kind === 'zixing' ? 'xing' : r.kind];
    if (!tx) continue;
    L.paras.push(tx.replace('{z}', day.zhi).replace('{o}', o ? `${POSZ[o.key]}${o.zhi}` : '').replace('{d}', o ? t.pillarDomain?.[o.key] || '家人和工作' : '').replace('{zs}', (r.ps || []).filter((p) => p !== day).map((p) => p.zhi).join('、')).replaceAll('{el}', r.el || '').replace('{g}', r.group || '').replace('{j}', T.dayJ[j]));
    const kn = T.relName[r.kind] || '';
    if (r.kind === 'chong' || r.kind === 'xing' || r.kind === 'hai') up('感情', -1, T.why.dayBad.replace('{k}', kn)); else if (j !== 'mid') up('感情', j === 'fav' ? 1 : -1, T.why[j === 'fav' ? 'dayGood' : 'dayPull'].replace('{k}', kn).replace('{el}', r.el || ''));
  }
  if (gd === '女' && gw['食傷'] >= 1.5 && gw['官殺'] > 0) { L.paras.push(T.shangJian); up('感情', -1, T.why.shangJian); }
  if (gd === '男' || gd === '女') tj('感情', jOf(gd === '女' ? '官殺' : '財'), 'spouse');
  // 工作、財務：格局講進來（成格的條件、破格的地方），跟錢有關的放財務
  const A = c.gejuA || { ok: [], bad: [] };
  const okW = [...A.ok, ...A.bad].filter((k) => !money(k) && gx(k)), okM = [...A.ok, ...A.bad].filter((k) => money(k) && gx(k));
  cats['工作'].paras.push(line('官殺'), okW.length ? T.gejuWork.replace('{geju}', c.geju).replace('{items}', okW.map(gx).join('；')) : T.gejuPlain.replace('{geju}', c.geju));
  tj('工作', jOf('官殺'), '官殺'); if (A.status === 'cheng') up('工作', 1, T.why.cheng.replace('{geju}', c.geju)); if (A.status === 'po') up('工作', -1, T.why.po.replace('{geju}', c.geju));
  cats['財務'].paras.push(line('財'), ...(okM.length ? [`命盤有${okM.map(gx).join('、')}。`] : []));
  tj('財務', jOf('財'), '財'); for (const k of okM) up('財務', A.ok.includes(k) ? 1 : -1, `命盤有${gx(k).split('（')[0]}`);
  cats['人際'].paras.push(line('比劫'), ...(whereOf('天乙貴人') ? [T.guiren.replace('{where}', whereOf('天乙貴人'))] : []));
  tj('人際', jOf('比劫'), '比劫'); if (whereOf('天乙貴人')) up('人際', 1, T.why.guiren);
  cats['健康'].paras.push(c.special ? T.health.special.replace('{geju}', c.geju) : T.health[c.strength]);
  if (c.strength === 'balanced') up('健康', 1, T.why.balanced); if (c.strength === 'weak') up('健康', -1, T.why.weak);
  cats['自我'].paras.push(line('印'), line('食傷'), ...['華蓋', '文昌', '驛馬'].filter(whereOf).map((k) => T.selfStar[k].replace('{where}', whereOf(k))));
  tj('自我', jOf('印'), '印'); tj('自我', jOf('食傷'), '食傷');
  // 結論放最前面
  for (const k of Object.keys(cats)) {
    const p = tone[k], n = toneN[k], ty = p && n ? 'mix' : p ? 'pos' : n ? 'neg' : 'mid';
    const jn = (a) => a.slice(0, ty === 'mix' ? 1 : 2).join('；');
    cats[k].paras.unshift(T.sum[ty].replace('{a}', T.area[k]).replace('{p}', jn(pr[k])).replace('{n}', jn(nr[k])));
  }
  return Object.values(cats);
}
function baziNatal(c, t, sys) {
  const pt = sys.texts;
  const out = [];
  const cell = (x, cls = '') => h('div', { class: 'bz-cell ' + cls }, x);
  const table = h('div', { class: 'bz-table gloss-skip', style: { gridTemplateColumns: `44px repeat(${c.pillars.length}, 1fr)` } },
    cell(''), ...c.pillars.map((p) => cell(p.name, 'head')),
    cell('十神', 'rowh'), ...c.pillars.map((p) => cell(p.ganGod, 'god')),
    cell('天干', 'rowh'), ...c.pillars.map((p) => cell(h('span', { class: 'el-' + element(p.gan) }, p.gan), 'big')),
    cell('地支', 'rowh'), ...c.pillars.map((p) => cell(h('span', { class: 'el-' + zhiElement(p.zhi) }, p.zhi), 'big')),
    cell('藏干', 'rowh'), ...c.pillars.map((p) => cell(p.hide.map((x) => h('div', {}, `${x.gan} ${x.god}`)), 'hide')));
  const head = (x) => h('strong', {}, x);

  // 先介紹名詞，後面的段落直接用這些名詞
  out.push(...block('命盤', table, h('div', { class: 'muted small gloss-skip' }, '看不懂的名詞，點右上角「名詞」查。'),
    !c.hasTime ? muted('沒有出生時間，所以沒有時柱；五行和十神都只看三柱。') : null,
    ...c.notes.map((x) => h('div', { class: 'warn' }, x))));

  const mz = c.pillars[1].zhi;
  const ws = wangShuai(c.dm, mz);
  out.push(...block(`日主：${c.dm}${c.dmElement}`,
    para(t.dayMaster[c.dm]),
    para(`月令是${mz}（${t.season[mz]}）：${t.dmMonth[c.dm][mz]}`),
    para(`月令對${c.dm}${c.dmElement}是「${ws}」：${t.wangshuai[ws].replace(/^.：/, '')}`),
    tiaohouLine(c) ? para(tiaohouLine(c)) : null,
    muted(t.source),
    c.special ? muted(`這是一般命盤的看法；你的命盤是${c.geju}，喜忌以${c.geju}為準。`) : null));

  // 身強弱和喜忌：每一組十神說明為什麼是你的喜用或忌神、遇到時會怎樣
  const order = [...c.fav, ...c.unfav, ...['印', '比劫', '食傷', '財', '官殺'].filter((g) => !c.fav.includes(g) && !c.unfav.includes(g))];
  const J = { fav: '喜用', unfav: '忌神', mid: '不算喜忌' };
  const intro = favIntro(c, pt);
  out.push(...block(`${c.special ? c.special.name : STRENGTH[c.strength]}、喜用和忌神`,
    c.special ? para(intro.join('')) : para(`幫日主的字（比劫、印）佔 ${Math.round(c.ratio * 100)}%，屬於${STRENGTH[c.strength]}。${intro[0].replace(/^你(身弱|身強)，/, '').replace(/^你的命盤中和，/, '')}`),
    !c.special && intro[1] ? para(intro[1]) : null,
    c.edge ? para(edgeText(c, pt)) : null,
    c.extreme ? para(pt.extreme[c.extreme]) : null,
    ...order.map((g) => {
      const j = c.fav.includes(g) ? 'fav' : c.unfav.includes(g) ? 'unfav' : 'mid';
      return item(h('div', { class: 'row', style: { gap: '6px' } }, head(`${g}（${groupElement(c.dm, g)}）`), h('span', { class: 'chip ' + (j === 'fav' ? 'fav' : j === 'unfav' ? 'unfav' : '') }, J[j])),
        para(whyText(c, g, pt).replace(/^你(身弱|身強|是中和)，/, '')),
        para(`遇到${g}的年月：${pt.come[g]}${pt.outcome[g][j] || ''}`));
    }),
    c.fav.length ? para(`喜用五行是${[...new Set(c.fav.map((g) => groupElement(c.dm, g)))].join('、')}，傳統上對應：`) : null,
    ...(c.fav.length ? [...new Set(c.fav.map((g) => groupElement(c.dm, g)))].map((el) => para(`${el}：${pt.wuxingUse[el]}`)) : []),
    c.fav.length ? muted('顏色、方位、行業是傳統五行的對應，當參考就好。') : null));

  // 接下來幾年
  const y0 = new Date().getFullYear();
  out.push(...block('接下來五年',
    ...[0, 1, 2, 3, 4].map((k) => {
      const yr = sys.year(y0 + k);
      const gz = yr.title.split(' ')[1].replace('年', '');
      const sg = tenGodOf(c, gz[0]), bg = tenGodOf(c, HIDE[gz[1]][0]);
      return para(`${y0 + k} ${gz}：天干${sg}${tagJ(c, sg)}、地支${bg}${tagJ(c, bg)}${yr.level ? `，${yr.level.name}` : ''}。`);
    }),
    (() => { const f = nextFuyin(c, y0); return f ? para(`下一次流年伏吟在 ${f.y} 年：${f.gz}年的干支跟你的${f.p.name}一樣，${pt.fuyin[f.p.key].replace(/^.*?：/, '')}`) : null; })(),
    muted('在運勢分頁的流年可以切換年份看完整解讀。')));

  out.push(...block(`格局：${c.geju}`, ...gejuParas(c, t).map((x) => (typeof x === 'string' ? para(x) : x)), muted(t.gejuNote)));
  out.push(...block('六類', ...catBlocks({ cats: baziNatalCats(c, t) })));

  const groupOf = (el) => ['比劫', '食傷', '財', '官殺', '印'].find((g) => groupElement(c.dm, g) === el);
  const total = c.dist.reduce((s, d) => s + d.v, 0);
  const elLines = [...c.dist.filter((d) => d.v / total >= 0.3).map((d) => t.element[d.el].high), ...c.dist.filter((d) => d.v / total <= 0.07).map((d) => t.element[d.el].low)];
  const most = [...c.dist].sort((a, b) => b.v - a.v)[0], least = [...c.dist].sort((a, b) => a.v - b.v)[0];
  out.push(...block('五行',
    bars(c.dist.map((d) => ({ ...d, lab: `${d.el}・${groupOf(d.el)}` }))),
    para(`最多的是${most.el}（${Math.round(most.v / total * 100)}%），最少的是${least.el}（${Math.round(least.v / total * 100)}%）。`),
    ...elLines.map((x) => para(x)),
    !elLines.length ? muted('五行分布平均，沒有特別旺或特別少的。') : null,
    muted('長條左邊寫五行和它對你是哪一組十神。天干各算 1（含日主自己），地支依藏干比例分配；佔三成以上算旺，不到 7% 算少。')));

  const g = godWeights(c);
  const groups = Object.entries(g.w).sort((a, b) => b[1] - a[1]);
  const gLines = [...groups.filter(([, v]) => v / g.total >= 0.3).map(([k]) => t.group[k].many), ...groups.filter(([, v]) => v === 0).map(([k]) => t.group[k].none)];
  const present = Object.keys(t.tenGod).filter((k) => g.seen[k]).sort((a, b) => g.seen[b] - g.seen[a]);
  out.push(...block('十神',
    gLines.length && groups[0][1] / g.total >= 0.3 ? null : para(`最多的是${groups[0][0]}（${Math.round(groups[0][1] * 10) / 10} 份），${t.group[groups[0][0]].many.replace(/^.{2,3}多：/, '')}`),
    ...gLines.map((x) => para(x)),
    muted('出現的十神（份量）：' + present.map((k) => `${k} ${Math.round(g.seen[k] * 10) / 10}`).join('、'))));

  // 四柱逐柱：天干、地支本氣各是哪個十神，放在這一柱代表什麼
  out.push(...block('四柱逐柱看',
    ...c.pillars.map((p) => {
      const bg = tenGodOf(c, HIDE[p.zhi][0]);
      const lines = [];
      if (p.key === 'day') {
        lines.push(para(`天干是日主（你自己），地支${p.zhi}的本氣是${bg}${tagJ(c, bg)}。${t.dayBranch[p.zhi].replace(/^日支(.)：/, '日支$1（夫妻宮）：')}${t.pillarGroup.day[GROUP[bg]]}`));
      } else {
        const sg = p.ganGod;
        lines.push(para(`天干${sg}${tagJ(c, sg)}、地支本氣${bg}${tagJ(c, bg)}。${GROUP[bg] !== GROUP[sg] ? joinSame(t.pillarGroup[p.key][GROUP[sg]], t.pillarGroup[p.key][GROUP[bg]]) : t.pillarGroup[p.key][GROUP[sg]]}`));
      }
      return item(h('div', { class: 'row', style: { gap: '6px' } }, head(`${p.name} ${p.gan}${p.zhi}`), h('span', { class: 'muted small' }, `${t.pillarDomain[p.key]}・${t.pillarAge[p.key]}`)), ...lines);
    })));

  // 地支之間的關係、神煞
  const zp = { year: '年支', month: '月支', day: '日支', time: '時支' };
  const fillN = (x, o) => Object.entries(o).reduce((a, [k, v]) => a.replaceAll(`{${k}}`, v), x);
  const relLine = (r) => {
    const R = t.natRel;
    if (r.kind === 'sanhe' || r.kind === 'banhe') return fillN(R[r.kind], { zs: r.ps.map((p) => p.zhi).join(''), el: r.el, g: r.group, j: tagJ(c, { 比劫: '比肩', 食傷: '食神', 財: '正財', 官殺: '正官', 印: '正印' }[r.group]) });
    const o = { a: zp[r.a.key], b: zp[r.b.key], za: r.a.zhi, zb: r.b.zhi, da: t.pillarDomain[r.a.key], db: t.pillarDomain[r.b.key], name: r.name || '' };
    return fillN(r.kind === 'xing' && r.name === '自刑' ? R.zixing : R[r.kind], o);
  };
  const rels = natalRelations(c);
  const stars = Object.entries(shenshaZhi(c)).flatMap(([k, zs]) => c.pillars.filter((p) => zs.includes(p.zhi)).map((p) => ({ k, p })));
  const starPos = (ps) => { const fresh = ps.filter((p) => !starSaid.has(p.key)); ps.forEach((p) => starSaid.add(p.key)); return fresh.length ? fresh.map((p) => t.star.pos[p.key]).join('；') : `同樣落在${ps.map((p) => p.name).join('、')}，兩顆一起看`; };
  const starSaid = new Set();
  out.push(...block('地支關係和神煞',
    muted(t.natRel.intro),
    ...(rels.length ? rels.map((r) => para(relLine(r))) : [para(t.natRel.none)]),
    (() => {
      if (!rels.length) return null;
      const has = (...k) => rels.some((r) => k.includes(r.kind));
      const miss = [!has('chong') && '相沖', !has('he') && '六合', !has('sanhe', 'banhe') && '三合或半合', !has('xing', 'hai') && '相刑、相害'].filter(Boolean);
      return miss.length ? muted(`四柱之間沒有${miss.join('、')}。`) : null;
    })(),
    muted(t.star.intro),
    ...(stars.length ? [...new Set(stars.map((x) => x.k))].map((k) => { const ps = stars.filter((x) => x.k === k).map((x) => x.p); return para(`${k}在${ps.map((p) => `${p.name}（${p.zhi}）`).join('、')}：${t.star[k]}${starPos(ps)}。`); }) : [para(t.star.none)])));

  // 大運：一生每一步在運勢分頁的「大運」，這裡只寫現在這一步
  if (c.dayun) {
    const yNow = new Date().getFullYear();
    const k = c.dayun.list.findIndex((d) => yNow >= d.startYear && yNow <= d.endYear);
    const d = c.dayun.list[k];
    out.push(...block('大運',
      d ? para(`現在走${d.gz}大運（${d.startYear}–${d.endYear}，虛歲 ${d.startAge}–${d.endAge}），天干${d.stemGod}${tagJ(c, d.stemGod)}、地支${d.branchGod}${tagJ(c, d.branchGod)}。`) : para(`${c.dayun.list[0].startYear} 年起運，現在還沒進入第一步大運。`),
      h('div', { class: 'list', style: { margin: 0 } }, h('button', { class: 'item', onclick: () => go(d ? `/fortune/decade/bazi/${k}` : '/fortune/decade/bazi/0') }, h('span', {}, '看這一步大運的完整解讀'), h('span', { class: 'chev' }, '›')),
        h('button', { class: 'item', onclick: () => { localStorage.setItem(SYS_KEY, 'bazi'); pendingJump = /^大運$/; go('/fortune'); } }, h('span', {}, '看一生每一步大運'), h('span', { class: 'chev' }, '›'))),
      !c.hasTime ? muted(t.dayunNoTime) : null));
  } else {
    out.push(...block('大運', para(t.dayunNone)));
  }
  out.push(h('div', { style: { height: '24px' } }));
  return out;
}
// ---------------- 紫微 ----------------
const zwToday = (c) => (c.gender ? (() => { try { return Z.horoscope(c, globalThis, new Date()); } catch { return null; } })() : null);

function ziweiNatalCard(c, t) {
  const h0 = zwToday(c);
  const dec = h0?.decadal && !h0.decadal.childhood ? h0.decadal : null;
  const soulP = c.palaces[c.soul];
  const majors = Z.majorsOf(soulP);
  return h('div', { class: 'panel stack', style: { gap: '10px' } },
    ...c.notes.map((x) => h('div', { class: 'warn' }, x)),
    h('div', { class: 'serif', style: { fontSize: '17px', color: 'var(--teal)' } }, `命宮在${soulP.zhi}・${majors.length ? majors.map((s) => s.name).join('、') : '空宮'}`),
    para(ziweiLead(c, t)),
    h('div', { class: 'gloss-skip' }, ziweiGrid(c, { decIdx: dec ? dec.idx : -1, today: dec ? `現在大限 ${dec.from}–${dec.to} 歲` : null })),
    muted(`淡紅底是命宮${dec ? '，綠框是現在的大限' : ''}；星名旁的小字是亮度，色塊是生年四化。${c.gender ? '' : '沒填性別，所以沒有大限。'}`));
}

/** 紫微名詞：一般解釋，加上這張命盤的情況 */
function zwGlossary(c, t) {
  const P = (i) => c.palaces[i];
  const where = (names) => names.map((n) => { const i = Z.starAt(c, n); return `${n}在${pn(P(i).name)}`; }).join('、');
  const empties = c.palaces.filter((p) => !Z.majorsOf(p).length);
  const soulMaj = Z.majorsOf(P(c.soul));
  const nh = Z.huaPlaces(c, c.lunar.yearGan);
  const mine = {
    flowPalaces: '每一層的夫妻宮、官祿宮…落在本命哪一宮，寫在流年、流月和大限的各類裡。',
    chart: null,
    soul: `你的命宮在${P(c.soul).zhi}，${soulMaj.length ? `主星是${soulMaj.map((s) => s.name + (s.bright || '')).join('、')}` : '沒有主星'}。`,
    body: `你的身宮在${pn(P(c.body).name)}（${P(c.body).zhi}）。`,
    major: `你的十四主星：${c.palaces.filter((p) => Z.majorsOf(p).length).map((p) => `${Z.majorsOf(p).map((x) => x.name).join('、')}在${pn(p.name)}`).join('；')}。`,
    empty: empties.length ? `你的命盤有 ${empties.length} 個空宮：${empties.map((p) => pn(p.name)).join('、')}。` : '你的命盤沒有空宮。',
    good: `${where(Z.GOOD)}。`,
    bad: `${where(Z.BAD)}。`,
    lucun: `祿存在${pn(P(Z.starAt(c, '祿存')).name)}，天馬在${pn(P(Z.starAt(c, '天馬')).name)}。`,
    bright: (() => { const all = c.palaces.flatMap((p) => Z.majorsOf(p)); const hi = all.filter((x) => x.bright === '廟').map((x) => x.name), lo = all.filter((x) => x.bright === '陷').map((x) => x.name); return [hi.length ? `你的主星在廟的有${hi.join('、')}` : '', lo.length ? `落陷的有${lo.join('、')}` : ''].filter(Boolean).join('，') + (hi.length || lo.length ? '。' : '你的主星沒有在廟或落陷的，力量都在中間。'); })(),
    sihua: null,
    natalHua: `你生在${c.yearGz}年，${nh.map((x) => `${x.star}化${x.hua}在${pn(P(x.idx).name)}`).join('、')}。`,
    sanfang: '你的命宮三方四正是命宮、財帛宮、官祿宮和遷移宮。',
    ju: `你是${c.juName}。`,
    mingzhu: `你的命主是${c.soulStar}，身主是${c.bodyStar}。`,
    decadal: c.gender ? `你是${c.yinyang}，大限${c.forward ? '順時針' : '逆時針'}走，從 ${c.ju} 歲起。` : '你還沒填性別，所以沒有排大限。',
    chong: (() => { const ji = nh.find((x) => x.hua === '忌'); return `你的生年化忌在${pn(P(ji.idx).name)}，對宮是${pn(P(Z.opposite(ji.idx)).name)}。`; })(),
    yearly: (() => { const h0 = zwToday(c); return h0?.yearly ? `今年${h0.yearly.gz}年，流年命宮在本命${pn(P(h0.yearly.idx).name)}。` : null; })(),
    monthly: (() => { const h0 = zwToday(c); return h0?.monthly ? `這個月是農曆${'正二三四五六七八九十'.split('').concat(['十一', '十二'])[h0.monthly.month - 1]}月，流月命宮在本命${pn(P(h0.monthly.idx).name)}。` : null; })(),
    childhood: c.ju > 1 ? `你是${c.juName}，${c.ju} 歲以前是童限，之後開始走大限。` : null,
  };
  return t.glossary.map((e) => ({ ...e, mine: mine[e.key], jump: e.key === 'empty' && !empties.length ? null : e.jump }));
}

function openZwGlossary(c, t) {
  termSheet('ziwei', '紫微名詞', zwGlossary(c, t));
}

const ZW_GOOD = ['輔', '魁', '昌', '曲', '祿存', '天馬'];
const ZW_BAD = ['擎羊', '陀羅', '火星', '鈴星', '地空', '地劫'];
const dot = (x) => (/[。！？]$/.test(x) ? x : x + '。');
// 一宮一段：主星定調 → 亮度 → 吉星補充 → 煞星轉折 → 生年四化
function zwPalaceText(c, t, p) {
  const name = p.name;
  const majors = Z.majorsOf(p);
  const aux = p.stars.filter((s) => s.kind !== 'major');
  const pairKey = (ms) => [...ms].sort((a, b) => Z.MAJORS.indexOf(a.name) - Z.MAJORS.indexOf(b.name)).map((s) => s.name).join('');
  const starsText = (ms) => (ms.length === 2 ? (name === '命宮' ? t.pair[pairKey(ms)] : t.pairAt[name][pairKey(ms)]) : t.star[ms[0].name].at[name]);
  const parts = [];
  if (majors.length) parts.push(starsText(majors));
  else {
    const o = c.palaces[Z.opposite(p.idx)], om = Z.majorsOf(o);
    if (om.length) parts.push(t.empty.replace('{opp}', o.name.replace('宮', '')).replace('{stars}', om.map((s) => s.name).join('、')) + starsText(om).replace(/^\S{2}和\S{2}同宮，/, ''));
    else parts.push(t.emptyNone);
  }
  const bl = (s) => s.name + (s.bright === '不' ? '亮度弱（不）' : s.bright);
  {
    const hi = majors.filter((s) => Z.brightLevel(s.bright) === 'high'), lo = majors.filter((s) => Z.brightLevel(s.bright) === 'low');
    const pick = (arr) => arr[p.idx % arr.length];
    const ov = t.brightAt[name], where = t.brightWhere[name];
    if (ov) {
      if (hi.length && lo.length) parts.push(ov.mix.replace('{hi}', hi.map(bl).join('、')).replace('{lo}', lo.map(bl).join('、')).replace('{loName}', lo.map((s) => s.name).join('、')));
      else if (hi.length) parts.push(ov.high.replace('{s}', hi.map(bl).join('、')));
      else if (lo.length) parts.push(ov.low.replace('{s}', lo.map(bl).join('、')));
    } else if (hi.length && lo.length) parts.push(t.brightMix.replace('{hi}', hi.map(bl).join('、')).replace('{lo}', lo.map(bl).join('、')).replace('{where}', where));
    else if (hi.length) parts.push(pick(t.brightHigh).replace('{s}', hi.map(bl).join('、')).replace('{where}', where));
    else if (lo.length) parts.push(pick(t.brightLow).replace('{s}', lo.map(bl).join('、')).replace('{where}', where));
  }
  const A = t.auxAt[name];
  const groups = (list) => {
    const by = new Map();
    for (const s of aux) { const g = t.auxGroup[s.name]; if (s.hua === '忌') continue; if (list.includes(g)) { if (!by.has(g)) by.set(g, []); by.get(g).push(s.name); } }
    return [...by.entries()].sort((x, y) => list.indexOf(x[0]) - list.indexOf(y[0]));
  };
  let good = groups(ZW_GOOD);
  const gi = good.findIndex(([g]) => g === '昌'), qi = good.findIndex(([g]) => g === '曲');
  if (gi >= 0 && qi >= 0) good = [...good.filter(([g]) => g !== '昌' && g !== '曲'), ['昌曲', [...good[gi][1], ...good[qi][1]]]];
  // 主星那段已經講到的意思，輔星只說「更明顯」，不再重講一次
  const mainText = (parts[0] || '').replace(/(不愛|不喜歡|避免|少有|沒有|不會)\S{2}/g, '');
  const frag = ([g]) => { const r = t.auxReinforceAt[name]?.[g] || t.auxReinforce[g]; return r && new RegExp(r[0]).test(mainText) ? r[1] : A[g]; };
  const goodFrag = good.map(frag);
  if (good.some(([g]) => g === '祿存') && good.some(([g]) => g === '天馬')) {
    goodFrag.splice(0, goodFrag.length, ...good.filter(([g]) => g !== '祿存' && g !== '天馬').map(frag), t.luma);
  }
  if (good.length) parts.push(`再加上${good.flatMap(([, n]) => n).join('、')}，${goodFrag.join('；')}。`);
  const bad = groups(ZW_BAD);
  if (bad.length) parts.push(`${good.length || majors.length ? '不過' : ''}${bad.flatMap(([, n]) => n).join('、')}也在這一宮，${bad.map(frag).join('；')}。`);
  const extra = good.map(([g]) => t.auxExtra[name]?.[g]).filter(Boolean);
  if (extra.length) parts.push(`${bad.length ? '另外，' : '不過'}${extra.join('；')}。`);
  const hs = p.stars.filter((s) => s.hua);
  if (hs.length === 1) {
    const x = hs[0], txt = t.hua[x.hua][name];
    if (x.hua === '忌') parts.push(`${parts.length > 1 ? '要特別留意的是' : ''}${x.name}帶著生年化忌，${txt}。`);
    else if (Z.brightLevel(x.bright) === 'low') parts.push(`${x.name}雖然${x.bright === '不' ? '亮度弱' : '落陷'}，但帶著生年化${x.hua}，${txt}。`);
    else if (x.hua === '權') parts.push(`${parts.length > 1 ? '另一面，' : ''}${x.name}帶著生年化權，${txt}。`);
    else if (bad.length) parts.push(`好在${x.name}帶著生年化${x.hua}，${txt}，${t.huaResolve[x.hua]}。`);
    else parts.push(`${x.name}又帶著生年化${x.hua}，${txt}。`);
  } else if (hs.length > 1) {
    const hasLuJi = hs.some((s) => s.hua === '祿') && hs.some((s) => s.hua === '忌');
    const ji = hs.find((s) => s.hua === '忌');
    if (ji) {
      // 化忌先講，吉化寫成「好在…」，讓讀者知道兩者怎麼並存
      const rest = hs.filter((s) => s !== ji);
      parts.push(`${parts.length > 1 ? '要特別留意的是' : ''}${ji.name}帶著生年化忌，${t.hua['忌'][name]}；${rest.map((s) => `${s.hua === '權' ? '同時' : '好在'}${s.name}化${s.hua}，${t.hua[s.hua][name]}`).join('；')}。${hasLuJi ? t.luJiSame : ''}`);
    } else parts.push(`${hs.map((s, i) => `${s.name}${i ? '' : '帶著生年'}化${s.hua}`).join('、')}都在這一宮：${hs.map((s) => t.hua[s.hua][name]).join('；')}。`);
  }
  return parts.map(dot).join('');
}

function zwPalaceItem(c, t, p) {
  const name = p.name;
  const majors = Z.majorsOf(p);
  const aux = p.stars.filter((s) => s.kind !== 'major');
  const head = h('div', { class: 'zw-stars' },
    h('strong', {}, `${pn(name)}（${p.gan}${p.zhi}）`),
    ...majors.map((s) => h('span', {}, s.name, s.bright ? h('span', { class: 'muted small' }, s.bright) : null, s.hua ? h('span', { class: 'zw-hua ' + s.hua }, '化' + s.hua) : null)),
    !majors.length ? h('span', { class: 'muted small' }, '空宮') : null,
    p.idx === c.body ? h('span', { class: 'badge' }, '身宮') : null);
  const auxLine = aux.length ? muted(aux.map((s) => s.name + (s.hua ? '化' + s.hua : '')).join('、')) : null;
  return h('div', { class: 'stack', id: `zw-p-${p.idx}`, style: { gap: '6px', scrollMarginTop: '60px' } },
    head, muted(t.palace[name].intro), auxLine, para(zwPalaceText(c, t, p)));
}

/** 命宮三方四正：吉煞星和生年四化合起來看 */
/** 化忌沖對宮 */
function zwChong(c, t, ft, idx) {
  const o = Z.opposite(idx), on = c.palaces[o].name;
  return ft.chong.replace('{a}', c.palaces[idx].name.replace(/宮$/, '')).replace('{b}', on.replace(/宮$/, '')).replace('{area}的事', on === '命宮' ? `你自己的狀態和方向` : `${t.palace[on].area}的事`).replace('{area}', t.palace[on].area);
}
const zwChildhood = (c, t) => (c.ju > 1 ? muted(t.childhood.replace('{ju}', c.ju).replace('{list}', ['命宮', '財帛宮', '疾厄宮', '夫妻宮', '福德宮'].slice(0, c.ju - 1).map((n, k) => `${k + 1} 歲看${n}`).join('、'))) : null);

function zwSanfangText(c, t, nh) {
  const S = t.sanfang, idxs = Z.sanfang(c.soul);
  const others = '財帛宮、官祿宮和遷移宮';
  const good = [], bad = [];
  for (const i of idxs) for (const st of c.palaces[i].stars) { if (Z.GOOD.includes(st.name)) good.push(st.name); if (Z.BAD.includes(st.name)) bad.push(st.name); }
  const hua = nh.filter((x) => idxs.includes(x.idx));
  const parts = [];
  if (good.length) parts.push(`吉星${good.join('、')}`);
  if (bad.length) parts.push(`煞星${bad.join('、')}`);
  if (hua.length) parts.push(`生年${hua.map((x) => `${x.star}化${x.hua}`).join('、')}`);
  let out = S.intro.replace('{others}', others);
  if (!parts.length) return out + S.none;
  const v = good.length + hua.filter((x) => x.hua !== '忌').length - bad.length - hua.filter((x) => x.hua === '忌').length;
  return out + S.stars.replace('{list}', parts.join('，')) + S.v[v >= 3 ? 'strong' : v >= 1 ? 'good' : v === 0 ? 'even' : 'hard'];
}

function ziweiNatal(c, t, sys) {
  const out = [];
  const ft = sys.texts;
  const h0 = zwToday(c);
  const dec = h0?.decadal && !h0.decadal.childhood ? h0.decadal : null;
  out.push(h('div', { class: 'gloss-skip', style: { marginTop: '12px' } }, ziweiGrid(c, {
    decIdx: dec ? dec.idx : -1, today: dec ? `現在大限 ${dec.from}–${dec.to} 歲` : null,
    onPick: (i) => { const el = document.getElementById(`zw-p-${i}`); if (!el) return; const d = el.closest('details'); if (d) d.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  })), h('div', { class: 'muted small gloss-skip' }, '點宮位跳到那一宮的解讀。淡紅底是命宮，綠框是現在的大限。'));
  const nh = Z.huaPlaces(c, c.lunar.yearGan);
  const byName = (n) => c.palaces.find((p) => p.name === n);
  out.push(...block('命宮：你這個人', zwPalaceItem(c, t, c.palaces[c.soul])));
  out.push(...block('命盤基本',
    ...c.notes.map((x) => h('div', { class: 'warn' }, x)),
    para(t.ju[String(c.ju)]),
    para(t.body[c.palaces[c.body].name]),
    para(t.soulBody.replace('{soul}', c.soulStar).replace('{body}', c.bodyStar).replace('{st}', t.mingzhu[c.soulStar]).replace('{bt}', t.shenzhu[c.bodyStar])),
    para(zwSanfangText(c, t, nh)),
    para(`你生在${c.yearGz}年，生年四化是${nh.map((x) => `${x.star}化${x.hua}（${pn(c.palaces[x.idx].name)}）`).join('、')}，各自的意思寫在下面的宮位裡。${zwChong(c, t, ft, nh.find((x) => x.hua === '忌').idx)}`)));
  // 十二宮依六類排：感情（夫妻、子女）、工作（官祿、父母）、財務、人際、健康、自我
  const fq = byName('夫妻');
  const PRI = { 忌: 0, 祿: 1, 權: 2, 科: 3 };
  const fh = fq.stars.filter((x) => x.hua).sort((a, b) => PRI[a.hua] - PRI[b.hua])[0];
  const nGood = fq.stars.filter((x) => Z.GOOD.includes(x.name)).length, nBad = fq.stars.filter((x) => Z.BAD.includes(x.name)).length;
  const tk = fh ? fh.hua : !Z.majorsOf(fq).length ? 'empty' : nBad > nGood ? 'sha' : nGood ? 'good' : 'plain';
  out.push(...block('十二宮逐宮看', muted('命宮寫在最上面，其他宮位依感情、工作、財務、人際、健康、自我六類排列。'),
    ...t.cat.order.flatMap(([cat, names]) => [
      h('div', { class: 'cat-block' }, h('div', { class: 'cat-head' }, h('span', { class: 'cat-name' }, cat), h('span', { class: 'cat-by gloss-skip' }, names.map(pn).join('、')))),
      ...names.filter((n) => byName(n).idx !== c.soul).map((n) => zwPalaceItem(c, t, byName(n))),
      cat === '感情' ? loveTails(t.cat.tail[tk]) : null,
    ])));
  // 大限
  if (!c.gender) out.push(...block('大限', para(ft.noGender), zwChildhood(c, t)));
  else {
    const list = c.palaces.filter((p) => p.decadal).sort((a, b) => a.decadal.from - b.decadal.from);
    const cur = [];
    if (h0?.decadal?.childhood) cur.push(para(ft.childhood.replace('{ju}', c.ju)));
    else if (dec) {
      const dp = c.palaces[dec.idx];
      cur.push(h('strong', {}, `現在：${dec.from}–${dec.to} 歲，大限命宮在本命${pn(dp.name)}（${dp.gan}${dp.zhi}）`));
      cur.push(para(ft.flowPalace.decadal[dp.name].replace(/^這十年的大限命宮(在本命.{2,3}|跟本命命宮重疊)，/, '')));
    }
    const k = dec ? list.findIndex((p) => p.idx === dec.idx) : -1;
    out.push(...block('大限', ...cur, zwChildhood(c, t),
      h('div', { class: 'list', style: { margin: 0 } },
        k >= 0 ? h('button', { class: 'item', onclick: () => go(`/fortune/decade/ziwei/${k}`) }, h('span', {}, '看這一段大限的完整解讀'), h('span', { class: 'chev' }, '›')) : null,
        h('button', { class: 'item', onclick: () => { localStorage.setItem(SYS_KEY, 'ziwei'); pendingJump = /^大限$/; go('/fortune'); } }, h('span', {}, '看一生每一段大限'), h('span', { class: 'chev' }, '›')))));
  }
  out.push(h('div', { style: { height: '24px' } }));
  return out;
}

const tenGodOf = (c, g) => (g === c.dm ? '比肩' : tenGodRaw(c.dm, g));

// ---------------- 月份頁 ----------------
async function monthPage(root, id, dateStr) {
  const page = h('div', {}, h('p', { class: 'center muted' }, '計算中…'));
  let glossFn = null;
  const nav = navbar(id === 'astro' ? '每月行運' : '流月', id !== 'astro' ? { label: '名詞', onclick: () => glossFn && glossFn() } : null);
  root.append(nav, page);
  let sys, entries;
  try { ({ sys, entries } = await loadAll(id)); } catch (err) { failed(page); return; }
  if (id !== 'astro' && sys.chart) natalTexts(id).then((t) => { glossFn = () => (id === 'ziwei' ? openZwGlossary(sys.chart, t) : openGlossary(sys.chart, t)); }).catch(() => {});
  const [y, m, d] = dateStr.split('-').map(Number);
  const p = sys.periodAt(new Date(y, m - 1, d, 12));
  if (!p) { fill(page, h('div', { class: 'empty' }, '找不到這個月份。')); return; }
  const det = sys.detail(p);
  const prev = sys.periodAt(new Date(p.start.getTime() - 86400000));
  const next = sys.periodAt(new Date(p.end.getTime() + 86400000));
  nav.querySelector('.title').textContent = `${NAME[id]}・${det.title}`;
  fill(page,
    h('div', { class: 'cal-head' },
      h('button', { class: 'arrow', 'aria-label': '上個月', onclick: () => go(monthPath(id, prev), { replace: true }) }, '‹'),
      h('div', { class: 'title center', style: { cursor: 'default' } }, det.title, h('div', { class: 'muted small' }, det.sub)),
      h('button', { class: 'arrow', 'aria-label': '下個月', onclick: () => go(monthPath(id, next), { replace: true }) }, '›')),
    h('div', { class: 'stack' }, ...periodBody(sys, p, entries)),
    h('div', { style: { height: '24px' } }));
}

// ---------------- 流年頁 ----------------
async function yearPage(root, id, y) {
  const page = h('div', {}, h('p', { class: 'center muted' }, '計算中…'));
  let glossFn = null;
  const nav = navbar('流年', id !== 'astro' ? { label: '名詞', onclick: () => glossFn && glossFn() } : null);
  root.append(nav, page);
  async function draw() {
    let birth, sys, entries;
    try { ({ birth, sys, entries } = await loadAll(id)); } catch (err) { failed(page); return; }
    if (id !== 'astro' && sys.chart) natalTexts(id).then((t) => { glossFn = () => (id === 'ziwei' ? openZwGlossary(sys.chart, t) : openGlossary(sys.chart, t)); }).catch(() => {});
    if (id === 'ziwei' && !sys.chart) {
      fill(page, h('div', { class: 'panel stack', style: { marginTop: '12px' } }, para(sys.texts.noTime), h('button', { class: 'btn primary block', onclick: () => editBirth(draw) }, birth?.date ? '填出生時間' : '設定生日和時間')));
      return;
    }
    const yr = sys.year(y);
    const thisYear = yearOf(id, sys, new Date());
    nav.querySelector('.title').textContent = `${NAME[id]}・${y} 年`;
    fill(page,
      h('div', { class: 'cal-head' },
        h('button', { class: 'arrow', 'aria-label': '上一年', onclick: () => go(`/fortune/year/${id}/${y - 1}`, { replace: true }) }, '‹'),
        h('div', { class: 'title center', style: { cursor: 'default' } }, yr.title, h('div', { class: 'muted small' }, yr.sub)),
        h('button', { class: 'arrow', 'aria-label': '下一年', onclick: () => go(`/fortune/year/${id}/${y + 1}`, { replace: true }) }, '›')),
      h('div', { class: 'panel stack', style: { gap: '10px' } },
        y === thisYear ? h('span', { class: 'badge', style: { alignSelf: 'flex-start' } }, '今年') : null,
        yr.level ? h('div', { class: 'row' }, dots(yr.level), h('strong', {}, yr.level.name), h('span', { class: 'muted small' }, id === 'bazi' ? '流年' : y === thisYear ? '今年慢行星' : '這一年慢行星'), yr.score !== undefined ? h('span', { class: 'muted small' }, `分數 ${signed(yr.score)}`) : null) : null,
        yr.summary ? summaryBox(yr.summary, yr.basis, yr.summaryMore || [], yr.summaryFold || []) : null,
        ...(sys.noScore ? [] : [yearBars(yr.periods, entries, yr.barLabel, (p) => go(monthPath(id, p))),
          muted(`點長條看那個月，往上加分、往下扣分${yr.periods.some((p) => p.score !== undefined) ? '' : '（設定生日後才有）'}；底下是月份和那段時間抽牌的則數。`)]),
        yr.view ? h('div', { class: 'gloss-skip' }, ziweiGrid(sys.chart, { decIdx: yr.view.decIdx, flow: yr.view })) : null,
        yr.view ? h('div', { class: 'muted small gloss-skip', style: { lineHeight: 1.6 } }, `淡綠底是這一年的流年命宮，框起來的「年祿」「年忌」是流年四化；淡紅底是本命命宮${yr.view.decIdx >= 0 ? '，綠框是現在的大限' : ''}。`) : null,
        ...yr.paras.map((x) => para(x)),
        ...(yr.planets ? slowTable(yr.planets) : []),
        ...catBlocks(yr),
        !sys.chart ? h('button', { class: 'btn primary block', onclick: () => editBirth(draw) }, '設定生日') : null),
      ...(sys.noScore ? [h('div', { class: 'section-title', style: { color: 'var(--primary)', fontSize: '15px' } }, '十二個月'),
        h('div', { class: 'panel', style: { padding: '8px 10px' } }, zwMonthList(yr.periods, entries, (p) => go(monthPath(id, p)))),
        muted('點月份看那個月。月份照農曆，日期是西曆起訖；右邊是那段時間抽牌的則數。')] : []),
      h('div', { style: { height: '24px' } }));
    runPendingJump();
  }
  await draw();
}

// ---------------- 出生資料 ----------------
async function editBirth(redraw) {
  const b = (await getBirth()) || {};
  const date = h('input', { class: 'input', type: 'date', value: b.date || '', max: '2100-12-31', min: '1901-01-01' });
  const time = h('input', { class: 'input', type: 'time', value: b.time || '' });
  const unknown = h('input', { type: 'checkbox' });
  unknown.checked = !!b.date && !b.time;
  const place = h('select', { class: 'input' },
    h('option', { value: '' }, '不填'),
    ...PLACES.map((p, i) => h('option', { value: String(i) }, p.name)),
    h('option', { value: 'custom' }, '其他（自己填經緯度）'));
  const lat = h('input', { class: 'input', type: 'number', step: '0.01', placeholder: '緯度，例如 25.03' });
  const lon = h('input', { class: 'input', type: 'number', step: '0.01', placeholder: '經度，例如 121.56' });
  const tz = h('input', { class: 'input', type: 'number', step: '0.5', placeholder: '時區，例如 8' });
  const gender = h('select', { class: 'input' }, h('option', { value: '' }, '不填'), h('option', { value: '女' }, '女'), h('option', { value: '男' }, '男'));
  gender.value = b.gender || '';
  const custom = h('div', { class: 'stack hidden' }, lat, lon, tz);
  if (b.place) {
    const i = PLACES.findIndex((p) => p.name === b.place.name && p.lat === b.place.lat);
    if (i >= 0) place.value = String(i);
    else { place.value = 'custom'; lat.value = b.place.lat; lon.value = b.place.lon; tz.value = b.place.tz; }
  }
  const solar = h('input', { type: 'checkbox' });
  solar.checked = !!b.trueSolar;
  const solarRow = h('label', { class: 'row small' }, solar, '用真太陽時排時辰（八字、紫微）');
  const sync = () => {
    solar.disabled = unknown.checked || place.value === ''; solarRow.style.opacity = solar.disabled ? '0.5' : '';
    time.disabled = unknown.checked; place.disabled = unknown.checked;
    if (unknown.checked) time.value = '';
    custom.classList.toggle('hidden', place.value !== 'custom' || unknown.checked);
  };
  unknown.addEventListener('change', sync);
  place.addEventListener('change', sync);
  sync();
  openSheet((close) => h('div', { class: 'stack' },
    h('h3', { class: 'serif' }, '出生資料'),
    h('div', { class: 'field' }, h('label', {}, '出生日期（西曆）'), date),
    h('div', { class: 'field' }, h('label', {}, '出生時間（選填，照出生證明上的時間填）'), time),
    h('label', { class: 'row small' }, unknown, '不知道出生時間'),
    h('div', { class: 'field' }, h('label', {}, '出生地（選填，用來算上升、宮位和日光節約時間）'), place, custom),
    solarRow,
    h('p', { class: 'muted small', style: { margin: 0 } }, '真太陽時照出生地看到太陽的位置定時間，要填出生時間和出生地才能換算。各派看法不同，不確定就不用勾。'),
    h('div', { class: 'field' }, h('label', {}, '性別（選填，八字排大運、紫微排大限用）'), gender),
    h('p', { class: 'muted small', style: { margin: 0 } }, '八字：沒有時間只排年月日三柱；大運要填性別才排。星座：沒有時間月亮只是大概；沒有地點算不出上升和宮位。紫微：要有出生時間才能排盤，大限要填性別。生日只存在這支手機，不會上傳，也不會放進匯出的備份檔。'),
    h('button', { class: 'btn primary block', onclick: async () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { toast('請先填出生日期'); return; }
      const y = Number(date.value.slice(0, 4));
      if (y < 1901 || y > 2099) { toast('出生年份請在 1901–2099 之間'); return; }
      let pl = null;
      if (!unknown.checked && place.value === 'custom') {
        const a = Number(lat.value), o = Number(lon.value), z = Number(tz.value);
        if (!lat.value || !lon.value || !tz.value || Math.abs(a) > 90 || Math.abs(o) > 180 || Math.abs(z) > 14) { toast('請填正確的緯度、經度和時區'); return; }
        pl = { name: `${a}, ${o}`, lat: a, lon: o, tz: z };
      } else if (!unknown.checked && place.value !== '') pl = { ...PLACES[Number(place.value)] };
      await setBirth({ date: date.value, time: unknown.checked ? '' : time.value, place: pl, gender: gender.value, trueSolar: solar.checked && !solar.disabled });
      resetSystems();
      close();
      redraw();
    } }, '儲存'),
    b.date ? h('button', { class: 'btn danger block', onclick: async () => {
      close();
      if (await confirmSheet({ title: '刪除出生資料？', message: '刪除後只顯示干支和天象，不顯示參考等級，也排不出紫微命盤。日記不受影響。', ok: '刪除', danger: true })) {
        await setBirth(null);
        resetSystems();
        redraw();
      }
    } }, '刪除出生資料') : null,
    h('button', { class: 'btn block', onclick: close }, '取消')));
}
