// 星座本命整頁：宮位一區、主要相位一小段、六類之間不重複；空宮不要每宮同一句；句型不要只差星名
import { sys, rng, randBirth, check, done, El_ } from './env.mjs';
const F = await import('../../js/views/fortune.js');
const S = await import('../../js/astro.js');
const N = Number(process.argv[2] || 120), r = rng(Number(process.argv[3] || 11));
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|；。|，。|、。|（）|(不過|但|只是)要留意的是/;
const FORBID = /晚婚|早婚|婚期|離婚|結婚年|懷孕|流產|死亡|過世|癌|絕症|體重|第三人|疾病/;
const shape = (x) => x.replace(/太陽|月亮|水星|金星|火星|木星|土星|天王星|海王星|冥王星|上升|天頂/g, 'P').replace(/(牡羊|金牛|雙子|巨蟹|獅子|處女|天秤|天蠍|射手|摩羯|水瓶|雙魚)座?/g, 'S').replace(/[火土風水]象/g, 'E').replace(/\d+/g, 'N').replace(/（[^）]*）/g, '');
const prob = {}, add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
const leaves = (el, out = []) => { const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(); if (own) out.push(own); for (const c of el.children || []) leaves(c, out); return out; };
let withH = 0, noH = 0;
for (let i = 0; i < N; i++) {
  let b = randBirth(r, 1940, 2015);
  if (i % 5 === 1) b = { ...b, time: '', place: null }; else if (i % 5 === 2) b = { ...b, place: null };
  const s = await sys('astro', b);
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
  } else {
    noH++;
    if (!/算不出宮位/.test(houses)) add('沒時間沒寫原因', tag);
  }
  // 相位：每組至少兩句
  const A = S.natalSummary(s.chart).aspects.slice(0, 10);
  const ap = L.slice(iA, iC).filter((x) => x.length > 20 && !/^相位是/.test(x));
  if (ap.length !== A.length) add('相位數量對不上', `${tag} ${ap.length}/${A.length}`);
  for (const p of ap) if (p.split('。').filter(Boolean).length < 2) add('相位只有一句', `${tag} ${p}`);
  if (A.length >= 4 && ap.filter((p) => p.split('。').filter(Boolean).length >= 3).length < Math.min(4, A.length)) add('重要相位沒寫長', tag);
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
for (const k of ['段落順序', '缺字或標點', '不該預測', '六類還有宮位細節', '少了宮', '宮的內文太少', '宮只有一句', '空宮說明重複', '沒時間沒寫原因', '相位數量對不上', '相位只有一句', '重要相位沒寫長', '同頁重複', '只差星名的句型重複'])
  check(`星座本命宮位和相位 ${k}（${N} 張盤，${withH} 張有宮位）`, !prob[k], prob[k] ? `${prob[k].length} 個，例如 ${prob[k].slice(0, 3).join('；')}` : '');
check('星座本命 有測到沒宮位的盤', noH > 0);
done();
