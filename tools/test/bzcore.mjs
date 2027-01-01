// 八字本命和流年：本命「你這個人」和六類不跟別區重複、同一段不矛盾；流年同一年的六類主題不重複；印出字數
import { sys, rng, randBirth, check, done, El_ } from './env.mjs';
const F = await import('../../js/views/fortune.js');
const N = Number(process.argv[2] || 40), r = rng(Number(process.argv[3] || 9));
const leaves = (el, out = []) => { const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(); if (own) out.push(own); for (const c of el.children || []) leaves(c, out); return out; };
const cj = (x) => (x.match(/[\p{Script=Han}]/gu) || []).length;
const HOLE = /\{\w+\}|undefined|NaN|null|。。|，，|：。|；。|，。|、。|（）|你你/;
const sens = (t) => t.split(/(?<=[。；])/).map((x) => x.replace(/^.*?：/, '').replace(/[。；]$/, '').trim()).filter((x) => x.length >= 10);
const bg = (a) => new Set([...a].slice(0, -1).map((ch, i) => ch + a[i + 1]));
const ovl = (a, b) => { const A = bg(a), B = bg(b); return [...A].filter((z) => B.has(z)).length / Math.max(1, Math.min(A.size, B.size)); };
const CATS = ['感情', '工作', '財務', '人際', '健康', '自我'];
const CONTRA = [['身強', '身弱'], ['對你是喜用', '對你是忌神，錢來得比較辛苦'], ['體力和意志都撐得住', '體力要省著用']];
const prob = {}, add = (k, x) => { (prob[k] = prob[k] || []).push(x); };
const len = { 本命全頁: [], 你這個人: [], 六類每類: [], 流年六類每類: [] };
const page = async (route) => { const root = new El_('div'); await F.render(root, route.split('/').slice(3), route); await new Promise((q) => setTimeout(q, 20)); return leaves(root); };
const catParas = (L, from, to) => { const out = {}; let c = null; for (const x of L.slice(from, to)) { if (CATS.includes(x)) { c = x; out[c] = []; continue; } if (c && !/^(看|單身|有伴|只看|時間與依據|依據|›|▸)/.test(x) && cj(x) > 15) out[c].push(x); } return out; };
for (let i = 0; i < N; i++) {
  const b = randBirth(r, 1950, 2008);
  await sys('bazi', b);
  const tag = `${b.date} ${b.time || ''} ${b.gender || ''}`;
  const L = await page('/fortune/natal/bazi');
  const i1 = L.indexOf('你這個人'), i2 = L.indexOf('六類'), i3 = L.indexOf('五行');
  if (!(i1 >= 0 && i2 > i1 && i3 > i2)) { add('本命段落順序', tag); continue; }
  const me = L.slice(i1 + 1, L.findIndex((x, k) => k > i1 && /^日主：/.test(x))).join('');
  const cp = catParas(L, i2, i3), rest = [...L.slice(0, i1), ...L.slice(L.findIndex((x, k) => k > i1 && /^日主：/.test(x)), i2), ...L.slice(i3)].join('');
  len.本命全頁.push(cj(L.join(''))); len.你這個人.push(cj(me));
  for (const c of CATS) { const t = (cp[c] || []).join(''); if (!t) { add('本命六類缺', `${tag} ${c}`); continue; } len.六類每類.push(cj(t.replace(/建議：.*$/, '')));
    if (HOLE.test(t)) add('本命缺字或標點', `${tag} ${c} ${t.match(HOLE)[0]}`);
    for (const [a, z] of CONTRA) if (t.includes(a) && t.includes(z)) add('本命同一段矛盾', `${tag} ${c} ${a}／${z}`);
    for (const s of sens(t)) if (rest.includes(s) || me.includes(s)) add('本命六類跟別區重複', `${tag} ${c} ${s}`); }
  if (HOLE.test(me)) add('本命缺字或標點', `${tag} 你這個人 ${me.match(HOLE)[0]}`);
  const all = CATS.flatMap((c) => (cp[c] || []).flatMap(sens)); const d6 = all.filter((x, k) => all.indexOf(x) !== k); if (d6.length) add('本命六類自己重複', `${tag} ${d6[0]}`);
  // 流年：同一年各類的第一段不要講同一件事
  for (const y of [2026, 2027, 2028]) {
    const Y = await page(`/fortune/year/bazi/${y}`), k0 = Y.findIndex((x) => x === '感情'), yp = catParas(Y, k0, Y.length);
    const first = CATS.map((c) => [c, (yp[c] || [])[0] || '']).filter(([, t]) => t);
    for (const [c, t] of first) len.流年六類每類.push(cj((yp[c] || []).join('')));
    for (let a = 0; a < first.length; a++) for (let z = a + 1; z < first.length; z++) { const o = ovl(first[a][1], first[z][1]); if (o > 0.5) add('流年同一年兩類太像', `${tag} ${y} ${first[a][0]}／${first[z][0]} ${Math.round(o * 100)}%`); }
  }
}
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
console.log(`各區平均字數（${N} 張盤）：${Object.entries(len).map(([k, v]) => `${k} ${avg(v)}`).join('，')}`);
for (const k of ['本命段落順序', '本命六類缺', '本命缺字或標點', '本命同一段矛盾', '本命六類跟別區重複', '本命六類自己重複', '流年同一年兩類太像']) check(`八字 ${k}（${N} 張盤）`, !(prob[k] || []).length, (prob[k] || []).slice(0, 4).join('\n'));
done();
