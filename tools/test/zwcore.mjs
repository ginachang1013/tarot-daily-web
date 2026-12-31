// 紫微本命頁的命宮和命盤基本：比任何一宮都長、不跟十二宮和六類重複句子、空宮也寫完整、不同的盤讀起來不一樣；印出各區平均字數
import { sys, rng, randBirth, check, done, El_ } from './env.mjs';
const F = await import('../../js/views/fortune.js');
const N = Number(process.argv[2] || 60), r = rng(Number(process.argv[3] || 5));
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|；。|，。|、。|（）|你你/;
const leaves = (el, out = []) => { const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(); if (own) out.push(own); for (const c of el.children || []) leaves(c, out); return out; };
const cj = (x) => (x.match(/[\p{Script=Han}]/gu) || []).length;
const sens = (t) => t.split(/(?<=[。；])/).map((x) => x.replace(/^.*?：/, '').replace(/[。；]$/, '').trim()).filter((x) => x.length >= 10);
const prob = {}, add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
const len = { 命宮: [], 命盤基本: [], 最長的一宮: [], 十二宮平均: [], 六類每類: [], 大限: [] }, seen = new Set();
let emptyN = 0, n = 0;
for (let i = 0; i < N; i++) {
  const b = randBirth(r, 1950, 2010);
  const s = await sys('ziwei', b);
  const root = new El_('div'); await F.render(root, ['ziwei'], '/fortune/natal/ziwei'); await new Promise((q) => setTimeout(q, 20));
  const L = leaves(root), at = (h) => L.indexOf(h);
  const i1 = at('命宮：你這個人'), i2 = at('命盤基本'), i3 = at('十二宮'), i4 = at('六類');
  const tag = `${b.date} ${b.time}`;
  if (!(i1 >= 0 && i1 < i2 && i2 < i3 && i3 < i4)) { add('段落順序', tag); continue; }
  n++;
  const i5 = L.indexOf('大限', i4), i6 = L.findIndex((x, k) => k > i5 && /^看這一段大限|^看一生每一段|^\d+ 歲以前是童限/.test(x));
  const ming = L.slice(i1 + 1, i2).join(''), basic = L.slice(i2 + 1, i3).join(''), pals = L.slice(i3 + 1, i4).filter((x) => cj(x) > 40), cats = L.slice(i4, i5 > 0 ? i5 : undefined).join('');
  const dec = i5 > 0 ? L.slice(i5 + 1, i6 > 0 ? i6 : undefined).join('') : '';
  len.六類每類.push(Math.round(cj(L.slice(i4 + 2, i5 > 0 ? i5 : undefined).filter((x) => !/^(看|感情|工作|財務|人際|健康|自我|單身|有伴)$/.test(x) && !/^看.*三方四正$/.test(x)).join('')) / 6)); if (dec) len.大限.push(cj(dec));
  { const cs = sens(cats).filter((x) => !/^看/.test(x)).map((x) => x.replace(/^[^，]{0,12}，/, '')).filter((x) => x.length >= 10); const d6 = cs.filter((x, k) => cs.indexOf(x) !== k); if (d6.length) add('六類自己重複', `${tag} ${d6[0]}`); for (const x of cs) if ((pals.join('') + ming + basic).includes(x)) add('六類跟十二宮、命宮或命盤基本重複', `${tag} ${x}`); }
  const isEmpty = /借對宮/.test(ming); if (isEmpty) emptyN++;
  if (HOLE.test(ming + basic)) add('缺字或標點', `${tag} ${(ming + basic).match(HOLE)[0]}`);
  for (const sub of ['三方四正', '生年四化', '身宮', '五行局、命主、身主']) if (!L.slice(i2, i3).includes(sub)) add('少了子標題', `${tag} ${sub}`);
  const mx = Math.max(...pals.map(cj));
  len.命宮.push(cj(ming)); len.命盤基本.push(cj(basic)); len.最長的一宮.push(mx); len.十二宮平均.push(Math.round(pals.reduce((a, x) => a + cj(x), 0) / Math.max(1, pals.length)));
  if (cj(ming) <= mx) add('命宮沒比最長的一宮長', `${tag}${isEmpty ? '（空宮）' : ''} ${cj(ming)} ≤ ${mx}`);
  if (cj(basic) <= mx) add('命盤基本沒比最長的一宮長', `${tag} ${cj(basic)} ≤ ${mx}`);
  const other = pals.join('') + cats, mine = [...sens(ming), ...sens(basic)];
  for (const x of mine) if (other.includes(x)) add('跟十二宮或六類重複', `${tag} ${x}`);
  const dup = mine.filter((x, k) => mine.indexOf(x) !== k); if (dup.length) add('命宮和命盤基本自己重複', `${tag} ${dup[0]}`);
  seen.add(ming);
}
const avg = (xs) => Math.round(xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length));
console.log(`各區平均字數（${n} 張盤，${emptyN} 張命宮空宮）：` + Object.entries(len).map(([k, v]) => `${k} ${avg(v)}`).join('，'));
check('有測到命宮空宮的盤', emptyN > 0, `${emptyN} 張`);
check(`不同的盤命宮讀起來不一樣（${seen.size}/${n} 種）`, seen.size >= n * 0.6);
for (const k of ['六類自己重複', '六類跟十二宮、命宮或命盤基本重複', '段落順序', '缺字或標點', '少了子標題', '命宮沒比最長的一宮長', '命盤基本沒比最長的一宮長', '跟十二宮或六類重複', '命宮和命盤基本自己重複']) check(`紫微本命 ${k}（${N} 張盤）`, !prob[k], (prob[k] || []).slice(0, 3).join('；'));
done();
