// 書上命例：答對的數量不能比上一版少。改規則而數字變多時，把 MIN 往上調。
import { B, fromPillars, check, done } from './env.mjs';
import { GEJU, FAV, DAYUN, DTS } from './cases.mjs';
const MIN = { geju: 73, fav: 22, dayun: 33, po: 4 };
let ok = 0, po = 0; const miss = [];
for (const [n, p, g] of GEJU) { const c = fromPillars(p.split(' ')); if (g.split('/').some((x) => c.geju.startsWith(x))) ok++; else miss.push(`${n} 書上${g}、算出${c.geju}`); if (!/從|化/.test(g) && c.gejuA.status === 'po') po++; }
check(`格局名稱 ${ok}／${GEJU.length}`, ok >= MIN.geju, miss.join('；'));
check('書上的好格被判破格的數量', po <= MIN.po, String(po));
ok = 0; const rev = [];
for (const [n, p, f, u] of FAV) { const c = fromPillars(p.split(' ')); let s = 0; for (const [l, k] of [[f, 1], [u, -1]]) for (const g of l.split(' ').filter(Boolean)) s += (c.fav.includes(g) ? 1 : c.unfav.includes(g) ? -1 : 0) * k; if (s > 0) ok++; else rev.push(n); }
check(`喜忌 ${ok}／${FAV.length}`, ok >= MIN.fav, '不同的有' + rev.join('、'));
ok = 0; let n = 0;
for (const [p, good, badL] of DAYUN) { const c = fromPillars(p.split(' ')); for (const [l, k] of [[good, 1], [badL, -1]]) for (const x of l.split(' ')) { const h = B.dayunHalves(c, x); n++; if ((h.front + h.back) * k > 0.3) ok++; } }
check(`大運方向 ${ok}／${n}`, ok >= MIN.dayun);
// 第二批命例：分一般和極旺極弱兩組，各自不能比上一版少
const D = { n: { ok: 0, n: 0, dy: 0, dn: 0 }, x: { ok: 0, n: 0, dy: 0, dn: 0 } }, GR = ['比劫', '食傷', '財', '官殺', '印'];
for (const [k, p, f, u, good, badL] of DTS) {
  const c = fromPillars(p.split(' ')), d = D[k], grp = (x) => GR.find((g) => g === x || B.groupElement(c.dm, g) === x);
  let s = 0, has = 0;
  for (const [l, m] of [[f, 1], [u, -1]]) for (const x of l.split(' ').filter(Boolean)) { has = 1; s += (c.fav.includes(grp(x)) ? 1 : c.unfav.includes(grp(x)) ? -1 : 0) * m; }
  if (has) { d.n++; if (s > 0) d.ok++; }
  for (const [l, m] of [[good || '', 1], [badL || '', -1]]) for (const x of l.split(' ').filter(Boolean)) { const h = B.dayunHalves(c, x); d.dn++; if ((h.front + h.back) * m > 0.3) d.dy++; }
}
check(`第二批命例・一般：喜忌 ${D.n.ok}／${D.n.n}、大運 ${D.n.dy}／${D.n.dn}`, D.n.ok >= 42 && D.n.dy >= 66);
check(`第二批命例・極旺極弱：喜忌 ${D.x.ok}／${D.x.n}、大運 ${D.x.dy}／${D.x.dn}（書上主張順勢，跟這裡的扶抑不同派）`, D.x.ok >= 11);
done();
