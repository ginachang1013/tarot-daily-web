// 書上命例：答對的數量不能比上一版少。改規則而數字變多時，把 MIN 往上調。
import { B, fromPillars, check, done } from './env.mjs';
import { GEJU, FAV, DAYUN } from './cases.mjs';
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
done();
