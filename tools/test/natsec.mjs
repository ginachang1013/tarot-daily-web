// 星座本命整頁：宮位一區、主要相位一小段、六類之間不重複；空宮不要每宮同一句；句型不要只差星名
import { sys, rng, randBirth, check, done, El_, Sys } from './env.mjs';
const F = await import('../../js/views/fortune.js');
const S = await import('../../js/astro.js');
const NC = await import('../../js/astro-natcat.js');
import fs from 'fs';
const T = JSON.parse(fs.readFileSync(new URL('../../data/natal-astro.json', import.meta.url))), AT = JSON.parse(fs.readFileSync(new URL('../../data/astro-texts.json', import.meta.url)));
const N = Number(process.argv[2] || 120), r = rng(Number(process.argv[3] || 11));
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|；。|，。|、。|（）|(不過|但|只是)要留意的是|你你/;
const FORBID = /晚婚|早婚|婚期|離婚|結婚年|懷孕|流產|死亡|過世|癌|絕症|體重|第三人|疾病/;
const shape = (x) => x.replace(/太陽|月亮|水星|金星|火星|木星|土星|天王星|海王星|冥王星|上升|天頂/g, 'P').replace(/(牡羊|金牛|雙子|巨蟹|獅子|處女|天秤|天蠍|射手|摩羯|水瓶|雙魚)座?/g, 'S').replace(/[火土風水]象/g, 'E').replace(/\d+/g, 'N').replace(/（[^）]*）/g, '');
const prob = {}, add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
const leaves = (el, out = []) => { const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(); if (own) out.push(own); for (const c of el.children || []) leaves(c, out); return out; };
let withH = 0, noH = 0, wholeN = 0;
for (let i = 0; i < N; i++) {
  let b = randBirth(r, 1940, 2015);
  if (i % 5 === 1) b = { ...b, time: '', place: null }; else if (i % 5 === 2) b = { ...b, place: null };
  // 普拉西度制和整宮制輪流測
  Sys.setHouseSystem(i % 2 ? 'whole' : 'placidus');
  const s = await sys('astro', b);
  if (s.chart.system === 'whole' && s.chart.cusps) wholeN++;
  const root = new El_('div'); await F.render(root, ['astro'], '/fortune/natal/astro'); await new Promise((q) => setTimeout(q, 20));
  const L = leaves(root), all = L.join('\n');
  const at = (h) => L.indexOf(h);
  const iP = at('其他行星落座與落宮'), iH = at('宮位'), iE = at('元素與模式'), iA = at('主要相位'), iC = at('六類');
  const tag = `${b.date} ${b.time || '無時'}${b.place ? '' : '無地'}`;
  if (!(iP < iH && iH < iE && iE < iA && iA < iC)) { add('段落順序', tag); continue; }
  const houses = L.slice(iH, iE).join('\n'), asps = L.slice(iA, iC).join('\n'), cats = L.slice(iC).join('\n');
  if (HOLE.test(all)) add('缺字或標點', `${tag} ${all.match(HOLE)[0]}`);
  if (FORBID.test(houses + asps)) add('不該預測', `${tag} ${(houses + asps).match(FORBID)[0]}`);
  if (/看宮位細節/.test(cats)) add('六類還有宮位細節', tag);
  if (s.chart.cusps) {
    withH++;
    for (let h = 1; h <= 12; h++) if (!houses.includes(`第 ${h} 宮`)) add('少了宮', `${tag} 第 ${h} 宮`);
    // 每宮的內文至少兩句（宮頭、宮主星）
    const paras = L.slice(iH, iE).filter((x) => x.length > 30 && /宮主星|管這一宮|宮頭就是|整宮制裡/.test(x));
    if (paras.length < 12) add('宮的內文太少', `${tag} ${paras.length} 段`);
    for (const p of paras) if (p.split('。').filter(Boolean).length < 2) add('宮只有一句', `${tag} ${p}`);
    if ((houses.match(/空宮/g) || []).length > (s.chart.cusps.length + 2)) add('空宮說明重複', tag);
    // 同宮主星不能叫讀者去翻別宮；宮主星落在哪一宮要寫出那一宮是什麼
    const OLD = /宮主星同樣是|一起走|都落在第|也跟第 \d+ 宮的事|同樣跟/;
    if (OLD.test(houses + cats)) add('同宮主星舊句型', `${tag} ${(houses + cats).match(OLD)[0]}`);
    for (const m of houses.matchAll(/宮主星\S{2,3}(（[^）]*）)?落在第 (\d+) 宮(.)/g)) if (m[3] !== '（') add('宮主星沒寫那宮是什麼', `${tag} ${m[0]}`);
    for (const m of houses.matchAll(/也管第 (\d+) 宮(.)/g)) if (m[2] !== '（') add('宮主星沒寫那宮是什麼', `${tag} ${m[0]}`);
    // 六類：每類一句宮位的綜合說法；結論用到的宮位訊號，這一類的文字裡要看得到
    for (const c of NC.natalCats(s.chart, T, AT)) {
      const body = c.paras.slice(1).join(''), hl = body.match(/(從宮位看|放到宮位上看|宮位這邊)，[^。]*。/);
      if (!hl) { add('六類沒有宮位句', `${tag} ${c.key}`); continue; }
      for (const [, p, h] of c.paras[0].matchAll(/(太陽|月亮|水星|金星|火星|木星|土星|天王星|海王星|冥王星)在第 (\d+) 宮/g)) if (!new RegExp(`${p}[^；]*在第 ${h} 宮`).test(hl[0])) add('結論的宮位沒依據', `${tag} ${c.key} ${p}在第 ${h} 宮`);
      for (const [, p] of c.paras[0].matchAll(/宮主星(太陽|月亮|水星|金星|火星|木星|土星|天王星|海王星|冥王星)在本宮/g)) if (!hl[0].includes(`宮主星${p}就在`)) add('結論的宮位沒依據', `${tag} ${c.key} 宮主星${p}`);
    }
  } else {
    noH++;
    if (!/算不出宮位/.test(houses)) add('沒時間沒寫原因', tag);
  }
  // 相位：每組至少三句（關係、表現、順和要留意的一面）
  const A = S.natalSummary(s.chart).aspects.slice(0, 10);
  const ap = L.slice(iA, iC).filter((x) => x.length > 20 && !/^相位是/.test(x));
  if (ap.length !== A.length) add('相位數量對不上', `${tag} ${ap.length}/${A.length}`);
  for (const p of ap) if (p.split('。').filter(Boolean).length < 2) add('相位只有一句', `${tag} ${p}`);
  for (const p of ap) if (p.split('。').filter(Boolean).length < 3) add('相位少於三句', `${tag} ${p}`);
  // 整頁同句、只差星名的句型（宮位、相位、六類之間）
  const seen = new Map(), shapes = new Map();
  for (const [sec, txt] of [['行星', L.slice(iP, iH).join('')], ['宮位', houses], ['相位', asps], ['六類', cats]]) {
    for (const x of txt.split(/(?<=[。；])/)) {
      if (x.length < 14) continue;
      if (seen.has(x)) add('同頁重複', `${tag} ${seen.get(x)}/${sec} ${x}`); seen.set(x, sec);
      if (sec === '宮位' || sec === '相位') { const sh = shape(x); shapes.set(sh, (shapes.get(sh) || 0) + 1); if (shapes.get(sh) === 3) add('只差星名的句型重複', `${tag} ${sec} ${x}`); }
    }
  }
}
for (const k of ['段落順序', '缺字或標點', '不該預測', '六類還有宮位細節', '少了宮', '宮的內文太少', '宮只有一句', '空宮說明重複', '同宮主星舊句型', '宮主星沒寫那宮是什麼', '六類沒有宮位句', '結論的宮位沒依據', '沒時間沒寫原因', '相位數量對不上', '相位只有一句', '相位少於三句', '同頁重複', '只差星名的句型重複'])
  check(`星座本命宮位和相位 ${k}（${N} 張盤，${withH} 張有宮位）`, !prob[k], prob[k] ? `${prob[k].length} 個，例如 ${prob[k].slice(0, 3).join('；')}` : '');
check('星座本命 有測到沒宮位的盤', noH > 0);
check(`星座本命 有測到整宮制（${wholeN} 張）`, wholeN > 0);
Sys.setHouseSystem('placidus');
done();
