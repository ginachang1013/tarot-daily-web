// 文字和一致性：每一頁都不能有缺字、重複、不該預測的事；重點、內文、分數、長條要同方向
import fs from 'node:fs';
import { sys, rng, randBirth, El_, check, done, B } from './env.mjs';
const F = await import('../../js/views/fortune.js');
const P = await import('../../js/systems.js');
const seed = Number(process.argv[2] || 1), N = Number(process.argv[3] || 8);
const r = rng(seed), issues = {};
const add = (k, x) => { (issues[k] = issues[k] || []).push(x); };
const FORBID = /晚婚|早婚|婚期|離婚|結婚年|懷孕|流產|死亡|過世|癌|絕症|體重|異性緣|被騙|第三人|由.{1,8}改成|遇到的人|遇到意想不到|容易遇到(好的(伴|對象|夥伴)|強烈|談得來|欣賞|合拍)|吃太多|認識人的(好)?(時機|機會|管道|主要管道)|緣分多半來自|值得見見|好醫生|早點看醫生|安排檢查|保暖|定期檢查、|和定期檢查|定期檢查比較|遇到(心動|喜歡)的人(?!可以)|強勢的對象|場合(認識|遇到)人/;
const HOLE = /\u0001|\{\w+\}|undefined|NaN|\[object|null|。。|，，|：。|；。|，。|、。|：：|（）|^，|－－/;
let pages = 0, natSet = new Set();
/** 重點框的白話不能夾術語（術語要在依據裡） */
const TERM = /[比劫食傷財官殺印]星|正財|偏財|正官|七殺|正印|偏印|比肩|劫財|食神|傷官|喜用|忌神|流年|流月|大運|大限|天干|地支|伏吟|太歲|格局|命宮|化[祿權科忌]|四化|本命|合相|四分|對分|三分|六分|[太水金火木土][陽星]|月亮|天王|海王|冥王/;
function scan(where, lines, sum, basis) {
  pages++;
  if (sum !== undefined) { if (sum && TERM.test(sum)) add('重點夾術語', `${where}：${sum.match(TERM)[0]}・${sum.slice(0, 70)}`); if (sum && !basis) add('重點缺依據', where); }
  const seen = new Set();
  for (const x of lines.filter(Boolean)) {
    if (HOLE.test(x)) add('缺字或標點', `${where}：${x.slice(0, 60)}`);
    if (FORBID.test(x)) add('不該預測', `${where}：${x.match(FORBID)[0]}・${x.slice(0, 60)}`);
    for (const s of x.split(/(?<=[。；])/)) { const k = s.trim(); if (k.length < 16 || /^[\d/–、（）逆行到年底初全 ]+(前後最明顯|靠近，但沒有完全對準)。$/.test(k) || /^(這段時間角度接近，但沒有到最準，力道比較溫和|最強在 [\d/、（）逆行 ]+)。$/.test(k) || /^天干.{2}(（..）)?、地支本氣/.test(k) || /^[\d/ ]+(年初在|進入).{2,12}。$/.test(k)) continue; if (seen.has(k)) add('同頁重複', `${where}：${k.slice(0, 60)}`); seen.add(k); }
  }
}
// 星座行運六類：每類要有結論和建議，行星和日期收在依據；結論寫到的時間要在依據裡，句型不能每類都一樣
const SUM_KEYS = ['偏順', '整體有助力', '助力比壓力多', '比較費力', '要多花點力氣', '有順也有累', '起伏比較明顯', '起伏最大', '沒有特別順', '大致平穩'];
const POS_KEYS = /^[^，：]*(偏順|整體有助力|助力比壓力多)/, NEG_KEYS = /^[^，：]*(比較費力|要多花點力氣)/;
const ATX = JSON.parse((await import('node:fs')).readFileSync(new URL('../../data/astro-texts.json', import.meta.url), 'utf8'));
const ATERM = /[太水金火木土]星|天王|海王|冥王|月亮|上升|天頂|宮主|第 \d+ 宮|合相|四分|對沖|三分|六合|相位|逆行|日食|月食|小限|回歸/;
const VAGUE = /多撐|起伏比較明顯|多花力氣|有順也有累/;
const prevPage = new Map();
const BZTERM = /[比劫食傷財官殺印]星|正財|偏財|正官|七殺|正印|偏印|比肩|劫財|食神|傷官|喜用|忌神|天干|地支|大運|流年|流月|格局|[日月年時]支|三合|半合|本命|神煞|桃花|本命背景|具體做法：/;
const ZWTERM = /化[祿權科忌]|四化|(命|兄弟|夫妻|子女|財帛|疾厄|遷移|交友|官祿|田宅|福德|父母)宮|大限|流年|流月|本命|三方四正|天機|太陽|武曲|天同|廉貞|天府|太陰|貪狼|巨門|天相|天梁|七殺|破軍|左輔|右弼|文昌|文曲|擎羊|陀羅|鈴星|地空|地劫/;
function ziweiCats(where, o) {
  const box = [o.summary, ...(o.summaryMore || [])].join('');
  if (ZWTERM.test(box)) add('紫微重點夾術語', `${where}：${box.match(ZWTERM)[0]}`);
  for (const c of o.cats || []) { const v = (c.paras || []).join(''); if (ZWTERM.test(v)) add('紫微段落夾術語', `${where} ${c.key}：${v.match(ZWTERM)[0]}・${v.slice(0, 50)}`); }
}
function baziCats(where, o) {
  const cs = (o.cats || []);
  const box = [o.summary, ...(o.summaryMore || [])].join('');
  if (BZTERM.test(box)) add('八字重點夾術語', `${where}：${box.match(BZTERM)[0]}`);
  const opens = [];
  for (const c of cs) {
    const v = (c.paras || []).join('');
    if (BZTERM.test(v)) add('八字段落夾術語', `${where} ${c.key}：${v.match(BZTERM)[0]}・${v.slice(0, 50)}`);
    if (c.paras?.[0]) opens.push(c.paras[0].slice(0, 6));
  }
  if (opens.length >= 4 && new Set(opens).size <= 2) add('八字段落開頭都一樣', where);
}
function astroCats(where, o, kind) {
  const cs = (o.cats || []).filter((c) => !c.flat);
  // 白話段落：看得到的文字不能有術語、模糊詞要說清楚、六類開頭不能都一樣
  const opens = [];
  for (const c of o.cats || []) {
    for (const x of c.paras || []) { const m = typeof x === 'string' && x.match(ATERM); if (m) add('星座段落夾術語', `${where} ${c.key}：${m[0]}・${x.slice(0, 50)}`); if (typeof x === 'string' && VAGUE.test(x)) add('星座段落有模糊詞', `${where} ${c.key}：${x.slice(0, 50)}`); }
    if (!c.flat) opens.push((c.paras?.[0] || '').replace(/^(今年|這十年|這個月|\d{4} 年)/, '').slice(0, 4));
  }
  if (opens.length >= 4 && new Set(opens).size <= 2) add('星座段落開頭都一樣', `${where} ${opens.join('/')}`);
  // 前後兩年同一類：不能有兩句以上一模一樣
  if (kind === 'year') {
    const key = where.replace(/ \d{4}$/, ''), yr = +(where.match(/(\d{4})$/) || [])[1];
    const prev = prevPage.get(`${key}|${yr - 1}`);
    for (const c of cs) {
      const sen = new Set((c.paras || []).join('').split(/(?<=[。；])/).filter((q) => q.length >= 16));
      const pv = prev?.get(c.key); if (pv) { const same = [...sen].filter((q) => pv.has(q)); if (same.length >= 2) add('星座前後兩年句子重複', `${where} ${c.key}：${same[0].slice(0, 40)}`); }
      if (!prevPage.has(`${key}|${yr}`)) prevPage.set(`${key}|${yr}`, new Map());
      prevPage.get(`${key}|${yr}`).set(c.key, sen);
    }
  }
  if (/前後最明顯|沒有完全對準/.test(JSON.stringify(o.cats || []))) add('星座六類舊寫法', where);
  const rng = (w, re, all) => { if (all.test(w)) return [[-1e9, 1e9]]; return [...w.matchAll(re)].map((m) => [+m[1], +(m[2] || m[1])]); };
  const keys = new Set();
  for (const c of cs) {
    const n = (c.basis || []).reduce((a, g) => a + g.lines.length, 0);
    if (!c.head || c.head.length !== 2 || !n || n !== c.n) { add('星座六類缺結論或依據', `${where} ${c.key}`); continue; }
    const k = SUM_KEYS.find((x) => c.head[0].includes(x)); if (k) keys.add(k);
    const head = c.head[0].replace(/原因是.*$/, '');
    if (kind === 'decade' || kind === 'year') {
      const re = kind === 'decade' ? /(\d{4})(?:–(\d{4}))? 年/g : /(?<![\d/])(\d{1,2})(?:–(\d{1,2}))? 月/g, all = kind === 'decade' ? /這十年$/ : /^整年$/;
      const have = c.basis.flatMap((g) => rng(g.when, re, all));
      for (const [a, b] of rng(head.replace(/^(這十年|今年|\d{4} 年)/, ''), re, /$^/)) if (!have.some((r) => r[0] <= a && a <= r[1]) || !have.some((r) => r[0] <= b && b <= r[1])) add('星座結論的時間不在依據裡', `${where} ${c.key}：${c.head[0].slice(0, 60)}`);
    } else {
      const ws = c.basis.map((g) => g.when).join('');
      for (const x of head.match(/上旬|中旬|下旬/g) || []) if (!ws.includes(x) && !ws.includes('整個月')) add('星座結論的時間不在依據裡', `${where} ${c.key}：${c.head[0].slice(0, 60)}`);
      for (const d of (c.head[0].match(/原因是.*$/)?.[0] || '').match(/\d{1,2}\/\d{1,2}/g) || []) if (!c.basis.some((g) => g.lines.some((l) => l.includes(d)))) add('星座結論的時間不在依據裡', `${where} ${c.key} ${d}`);
    }
    if (c.key === '感情' && ((POS_KEYS.test(c.head[0]) && c.single === ATX.cat.tail.hard.s) || (NEG_KEYS.test(c.head[0]) && c.single === ATX.cat.tail.soft.s))) add('單身有伴和結論相反', `${where}：${c.head[0].slice(0, 40)}・${c.single}`);
    if (kind === 'decade') for (const g of c.basis) for (const l of g.lines) if (/^.{2,3}走第 \d+ 宮/.test(l) && /\d{4}\//.test(l)) add('宮位重複寫精確日期', `${where} ${l.slice(0, 40)}`);
    for (const g of c.basis) if (new Set(g.lines).size !== g.lines.length) add('同頁重複', `${where} ${c.key} 依據重複`);
    if (!c.paras[c.paras.length - 1].startsWith('具體做法：') || (kind !== 'month' && c.paras.length < 4)) add('星座六類沒加長', `${where} ${c.key} ${c.paras.length} 段`);
  }
  if (kind === 'year' && o.level && !(o.summaryMore || []).length) add('星座重點沒加長', where);
  if (cs.length >= 4 && keys.size === 1) add('星座結論句型都一樣', `${where} ${[...keys][0]}`);
  if (o.level && cs.length >= 3) {
    const pos = cs.filter((c) => POS_KEYS.test(c.head?.[0] || '')).length, neg = cs.filter((c) => NEG_KEYS.test(c.head?.[0] || '')).length;
    if ((o.level.dots >= 4 && neg === cs.length) || (o.level.dots <= 2 && pos === cs.length)) add('星座結論和分數相反', `${where} ${o.level.name}`);
  }
}

// 同一類裡，同一個月（年）不能一處寫順、一處寫費力，除非有一句寫「有順也有」
const POS_W = /比較順|偏順|順手|順的角度|使得上力|有利|好推進|比較好|助力|增加的機會/, NEG_W = /費力|多撐|分心|多花力氣|吃力|卡關|壓力的角度|要留意|多留意|容易被打亂/;
const GZ_M = /([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])月/g;
const monthsIn = (x) => {
  const out = [], t = x.replace(/\d{1,2}\/\d{1,2}/g, '');
  for (const m of t.matchAll(/(\d{1,2})–(\d{1,2}) 月/g)) for (let i = +m[1]; i <= +m[2]; i++) out.push(i + '月');
  for (const m of t.replace(/(\d{1,2})–(\d{1,2}) 月/g, '').matchAll(/((?:\d{1,2} ?月?、)*\d{1,2}) 月/g)) for (const n of m[1].split('、')) out.push(parseInt(n) + '月');
  for (const m of t.matchAll(/(20\d\d) 年/g)) out.push(m[1] + '年');
  for (const m of t.matchAll(GZ_M)) out.push(m[1]);
  for (const m of t.matchAll(/(正|十一|十二|十|二|三|四|五|六|七|八|九)月(?=（|化|、|和|比較|要)/g)) out.push('農' + m[1]);
  return out;
};
/** 紫微、八字的具體做法：節奏列了月份（年份）時，做法要寫出那幾段，不能只有一句通用的話 */
const GENERIC = new Set([...['bazi', 'ziwei'].flatMap((k) => Object.values(JSON.parse(fs.readFileSync(new URL(`../../data/${k}-texts.json`, import.meta.url))).deep.todo).flatMap((o) => Object.values(o)))]);
function todoCheck(where, o) {
  for (const c of o.cats || []) {
    const ps = (c.paras || []).filter((x) => typeof x === 'string');
    const td = ps.find((x) => x.startsWith('具體做法：')), rh = ps.find((x) => /^每(個月|一年)的節奏：/.test(x));
    if (!td) continue;
    if (GENERIC.has(td.slice(5)) && rh && /比較順|費力|要多留意/.test(rh)) add('具體做法太籠統', `${where} ${c.key}：${td.slice(0, 40)}`);
  }
}
function toneCheck(where, o) {
  todoCheck(where, o);
  for (const c of o.cats || []) {
    const txt = (c.paras || []).filter((x) => typeof x === 'string').join('。').replace(/（[^）]*）/g, '');
    const seen = { 1: new Map(), [-1]: new Map() }, ok = new Set();
    for (const sen of txt.split(/[。；]/)) {
      if (/有順也有|同一段時間裡/.test(sen)) { monthsIn(sen).forEach((m) => ok.add(m)); continue; }
      let pend = [];
      for (const seg of sen.split('，')) {
        pend.push(...monthsIn(seg));
        const p = POS_W.test(seg), n = NEG_W.test(seg);
        if (p && n) { pend = []; continue; }
        if (p || n) { pend.forEach((m) => seen[p ? 1 : -1].set(m, sen.slice(0, 70))); pend = []; }
      }
    }
    for (const [m, a] of seen[1]) if (seen[-1].has(m) && !ok.has(m)) add('同月寫成順又寫成費力', `${where} ${c.key} ${m}【順】${a}【費力】${seen[-1].get(m)}`);
  }
  // 八字流年重點框標的類別，那一類的內文也要同方向寫到那個月
  const AREA = { 感情: '感情', 工作: '工作', 錢的事: '財務', 人際: '人際', 作息和體力: '健康', 自己的狀態: '自我' };
  for (const x of o.summaryMore || []) for (const [part, sg] of [[x.split('；最該留意')[0], 1], [x.split('最該留意')[1] || '', -1]]) {
    if (!/最該把握|^的是/.test(part) && sg > 0) continue;
    for (const m of part.matchAll(/([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])月（[^，）]*，([^）]+)）/g)) {
      const c = (o.cats || []).find((cc) => cc.key === AREA[m[2]]); if (!c) continue;
      const t = c.paras.filter((y) => typeof y === 'string').join('。');
      const hit = t.split(/[。；]/).some((sen) => sen.includes(m[1]) && (sg > 0 ? /比較順/ : /比較費力/).test(sen.split(m[1])[1] || ''));
      if (!hit) add('重點框和內文月份不一致', `${where} ${m[1]} ${m[2]}`);
    }
  }
}
const lines = (o) => [o.summary, ...(o.summaryMore || []), o.basis, ...(o.paras || []), ...(o.cats || []).flatMap((c) => [...c.paras, c.single, c.partner, ...(c.basis || []).flatMap((g) => g.lines)]), o.flat, ...(o.tail || []), ...(o.events || [])];
const leafs = (el, out = []) => { for (const e of el.walk()) { const own = e.childNodes.filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(); if (own) out.push(own); } return out; };
const variants = [(b) => b, (b) => ({ ...b, gender: '' }), (b) => ({ ...b, time: '', place: null }), (b) => ({ ...b, place: null }), (b) => ({ ...b, trueSolar: true }),
  // 亥、巳月有用到調候的虛構生日
  (b) => ({ ...b, ...[['1968-11-17', '09:16'], ['1995-05-23', '04:02'], ['1987-05-26', '17:12']].map(([date, time]) => ({ date, time }))[seed % 3] })];
for (let i = 0; i < N; i++) {
  const b = variants[i % variants.length](randBirth(r, 1946, 2015)), tag = `${b.date} ${b.time || '無時'} ${b.gender || '無性別'}${b.place ? '' : ' 無地點'}`;
  for (const id of ['bazi', 'astro', 'ziwei']) {
    if (id === 'ziwei' && !b.time) continue;
    const s = await sys(id, b);
    for (const y of [2026, 2027 + (i % 4)]) {
      const Y = s.year(y); scan(`${id} ${tag} ${y}`, lines(Y), Y.summary, Y.basis); toneCheck(`${id} ${tag} ${y}`, Y); if (id === 'astro') astroCats(`${tag} ${y}`, Y, 'year'); if (id === 'bazi') baziCats(`${tag} ${y}`, Y); if (id === 'ziwei' && Y.cats) ziweiCats(`${tag} ${y}`, Y);
      const cur = P.periodYear(id, s.periodAt(new Date()));
      const other = (o, yy) => yy !== cur && /今年|[\p{Script=Han}]\d{4} 年/u.test(JSON.stringify(lines(o)));
      if (other(Y, y)) add('別的年份寫今年', `${id} ${tag} ${y}`);
      for (const p of Y.periods.filter((_, k) => k % 4 === i % 4)) {
        const d = s.detail(p); scan(`${id} ${tag} ${d.title}`, lines(d), d.summary, d.basis); toneCheck(`${id} ${tag} ${d.title}`, d); if (id === 'bazi') baziCats(`${tag} ${d.title}`, d); if (id === 'ziwei' && d.cats) ziweiCats(`${tag} ${d.title}`, d); if (id === 'astro') astroCats(`${tag} ${d.title}`, d, 'month');
        if (other(d, P.periodYear(id, p))) add('別的年份寫今年', `${id} ${tag} ${d.title}`);
        if (d.items.length && Math.abs(d.items.reduce((a, x) => a + x.pts, 0) - d.score) > 0.25) add('明細加起來不等於分數', `${id} ${tag} ${d.title}`);
      }
      if (Y.items.length && Math.abs(Y.items.reduce((a, x) => a + x.pts, 0) - Y.score) > 0.25) add('明細加起來不等於分數', `${id} ${tag} ${y}`);
      // 流月說「解讀在流年」的相位，流年頁一定要有；計分明細裡的相位也要全部寫到
      if (id === 'astro') {
        const body = Y.cats.flatMap((c) => [...c.paras, ...(c.basis || []).flatMap((g) => g.lines)]).join('\n');
        for (const it of Y.items.slice(0, -1)) if (!body.includes(`${it.label}：`)) add('流年漏寫相位', `${tag} ${y} ${it.label}`);
        for (const p of Y.periods) for (const x of s.detail(p).tail || []) { const m = x.match(/^從前幾個月延續的背景：(.+?)。/); for (const lab of m ? m[1].split('、') : []) if (!body.includes(`${lab}：`)) add('流年漏寫相位', `${tag} ${p.title} ${lab}`); }
      }
      if (id === 'astro') for (const x of lines(Y)) if (/都在容許度內/.test(x || '')) add('整年容許度', tag);
      if (id === 'bazi') { const w = Y.cats.flatMap((c) => c.paras).join(''); if (/格局比較能發揮/.test(w) && !/怕見的十神/.test(w) && Y.level.dots <= 2 && !/方向是對的/.test(w)) add('等級和格局的句子沒接上', `${tag} ${y}`); }
      const ysAll = Y.summary + (id === 'astro' ? (Y.summaryMore || []).join('') : '');
      if (Y.level && ((Y.level.dots >= 4 && !/比較順的是|比較順：|助力|好用/.test(ysAll) && !/平穩/.test(ysAll)) || (Y.level.dots <= 2 && !/要留意的是|壓力在|費力|比較吃力：|原因|要花力氣/.test(ysAll)))) add('等級和重點對不上', `${id} ${tag} ${y}`);
    }
    if (id === 'bazi' && s.decades()) for (const d of s.decades()) {
      const x = s.decade(d.k); if (id === 'bazi') baziCats(`大運 ${tag} ${d.title}`, x); if (id === 'ziwei') ziweiCats(`大限 ${tag} ${d.title}`, x); scan(`大運 ${tag} ${d.title}`, lines(x), x.summary, x.basis); toneCheck(`大運 ${tag} ${d.title}`, x);
      const work = x.cats.flatMap((c) => c.paras).join('');
      if (/會受到考驗/.test(x.summary) && /可以化解/.test(work)) add('大運重點和內文相反', `${tag} ${d.title}`);
      if (/整體是順的十年|整體偏順/.test(x.summary) !== (d.halves.frontLevel.dots >= 4 && d.halves.backLevel.dots >= 4)) add('大運重點和長條相反', `${tag} ${d.title}`);
      const sg = b.gender === '女' ? '官殺' : '財';
      if (/沒有配偶星/.test(work) && (B.HIDE[d.gz[1]].some((g) => B.GROUP[B.tenGod(s.chart.dm, g)] === sg) || B.relations(s.chart, d.gz).some((z) => z.group === sg))) add('配偶星漏看藏干', `${tag} ${d.title}`);
      x.years.forEach((y) => { if (y.level.name !== s.year(y.y).level.name) add('大運頁和流年頁等級不同', `${tag} ${y.y}`); });
    }
    // 換大運：每一步剛好有一個流年、一個流月寫到日期，流年那句的等級要跟大運頁一樣
    if (id === 'bazi' && s.decades()) for (const d of s.decades().slice(0, 9)) {
      const hit = [d.startYear - 1, d.startYear].map((y) => s.year(y)).filter((Y) => (Y.tail || []).some((x) => x.includes(`${d.gz}大運`) && /前後(換大運|起運)/.test(x)));
      const line = hit[0]?.tail.find((x) => /前後(換大運|起運)/.test(x)) || '';
      const mon = hit[0]?.periods.filter((p) => (s.detail(p).tail || []).some((x) => /前後(換大運|起運)/.test(x))) || [];
      if (hit.length !== 1 || mon.length !== 1 || !line.includes(d.halves.frontLevel.name)) add('換運日期', `${tag} ${d.title} 流年 ${hit.length}、流月 ${mon.length}`);
      for (const Y of hit) scan(`換運 ${tag} ${d.title}`, lines(Y), Y.summary, Y.basis);
    }
    if (id === 'ziwei' && s.decades()) for (const d of s.decades()) { const x = s.decade(d.k); if (id === 'bazi') baziCats(`大運 ${tag} ${d.title}`, x); if (id === 'ziwei') ziweiCats(`大限 ${tag} ${d.title}`, x); scan(`大限 ${tag} ${d.title}`, lines(x), x.summary, x.basis); toneCheck(`大限 ${tag} ${d.title}`, x); }
    if (id === 'astro') { const d = s.decade(); astroCats(`星座十年 ${tag}`, d, 'decade'); toneCheck(`星座十年 ${tag}`, d); scan(`星座十年 ${tag}`, [...lines(d), ...d.intro, ...d.planets.flatMap((p) => [p.intro, ...p.lines.map((l) => p.name + l)])], d.summary, d.basis); }
    // 整頁：本命頁和總覽
    for (const path of [`/fortune/natal/${id}`, '/fortune', `/fortune/year/${id}/2026`, ...(id === 'astro' ? ['/fortune/decade/astro/0'] : s.decades() ? [`/fortune/decade/${id}/${s.decades().find((x) => x.current)?.k ?? 0}`] : [])]) {
      localStorage.setItem('tarot-fortune-sys', id);
      const root = new El_('div'); await F.render(root, path.split('/').slice(3), path); await new Promise((q) => setTimeout(q, 30));
      const t = leafs(root); scan(`頁面 ${path} ${id} ${tag}`, t);
      if (path.startsWith('/fortune/natal/')) natSet = new Set(t.join('').split(/[。；：]/).map((x) => x.trim()).filter((x) => x.length >= 14));
      if (t.length < 15) add('頁面沒有內容', `${path} ${id} ${tag} ${t.join('|')}`);
    }
    // 本命頁的句子不能原封不動出現在流年、十年（大運、大限）的六類
    const dec = id === 'astro' ? s.decade() : s.decades() ? s.decade(s.decades().find((x) => x.current)?.k ?? 0) : null;
    for (const [w, o] of [['流年', s.year(2026)], ['十年', dec]]) for (const x of (o?.cats || []).flatMap((c) => c.paras).join('。').split(/[。；：]/)) if (natSet.has(x.trim())) add('本命和流年十年重複', `${id} ${tag} ${w}：${x.slice(0, 50)}`);
    natSet = new Set();
    for (const x of s.rules) if (HOLE.test(x)) add('缺字或標點', x.slice(0, 50));
  }
}
for (const k of ['紫微重點夾術語', '紫微段落夾術語', '八字重點夾術語', '八字段落夾術語', '八字段落開頭都一樣', '缺字或標點', '不該預測', '同頁重複', '本命和流年十年重複', '同月寫成順又寫成費力', '具體做法太籠統', '星座段落夾術語', '星座段落有模糊詞', '星座段落開頭都一樣', '星座前後兩年句子重複', '重點框和內文月份不一致', '重點夾術語', '重點缺依據', '流年漏寫相位', '明細加起來不等於分數', '整年容許度', '等級和格局的句子沒接上', '等級和重點對不上', '大運重點和內文相反', '大運重點和長條相反', '配偶星漏看藏干', '大運頁和流年頁等級不同', '換運日期', '頁面沒有內容', '別的年份寫今年', '星座六類舊寫法', '星座六類缺結論或依據', '星座結論的時間不在依據裡', '宮位重複寫精確日期', '星座結論句型都一樣', '星座結論和分數相反', '單身有伴和結論相反'])
  check(`${k}（第 ${seed} 組，${pages} 頁）`, !issues[k], issues[k] ? `${issues[k].length} 個，例如 ${[...new Set(issues[k])].slice(0, Number(process.env.SHOW || 4)).join('；')}` : '');
done();
