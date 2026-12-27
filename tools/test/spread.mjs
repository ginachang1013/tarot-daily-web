// 用法：node spread.mjs bazi|page|astro。分布：等級不能偏向某一邊，也不能因為年齡、性別或身強身弱而偏
import { B, S, A, lib, rng, randBirth, sys, check, done } from './env.mjs';
const r1 = (n) => Math.round(n * 10) / 10, side = (l) => Math.sign(l.dots - 3);
const pct = (a) => ['費力', '略費力', '持平', '略有利', '有利'].map((_, i) => Math.round(a.filter((l) => l.dots === i + 1).length / a.length * 100));
const fair = (a, lo = 8, hi = 40) => { const p = pct(a); return Math.min(p[0], p[4]) >= lo && Math.max(...p) <= hi && Math.abs(p[3] + p[4] - p[0] - p[1]) <= 12; };
const show = (a) => pct(a).join('／') + '（費力到有利，%）';
const part = process.argv[2] || 'all', on = (k) => part === 'all' || part === k;
if (on('bazi')) {
const r = rng(5), all = [], by = { weak: [], strong: [], balanced: [] }, dy = [], late = [], early = [], sex = { 男: [], 女: [] };
const st = {};
for (let i = 0; i < 900; i++) {
  const c = B.natalChart(lib, randBirth(r)), base = B.baseline(c), k = c.special ? 'special' : c.strength; st[k] = (st[k] || 0) + 1;
  for (let j = 0; j < 60; j++) { const l = B.levelOf(r1(B.scorePillar(c, B.GANS[j % 10] + B.ZHIS[j % 12]).score - base)); all.push(l); by[k]?.push(l); }
  c.dayun.list.forEach((d, q) => { const h = B.dayunHalves(c, d.gz); for (const l of [h.frontLevel, h.backLevel]) { dy.push(l); (q < 4 ? early : late).push(l); sex[c.birth.gender].push(l); } });
}
check('身強身弱比例', st.weak < 900 * 0.5 && st.strong > 900 * 0.2 && st.special < 900 * 0.04, JSON.stringify(st));
check('八字流年', fair(all), show(all));
check('八字流年・身弱', fair(by.weak), show(by.weak)); check('八字流年・身強', fair(by.strong), show(by.strong)); check('八字流年・中和', fair(by.balanced, 5, 45), show(by.balanced));
check('八字大運', fair(dy), show(dy));
const mean = (a) => a.reduce((s, l) => s + l.dots, 0) / a.length;
check('大運前半生和後半生', Math.abs(mean(early) - mean(late)) < 0.12, `${mean(early).toFixed(2)}、${mean(late).toFixed(2)}`);
check('大運男和女', Math.abs(mean(sex.男) - mean(sex.女)) < 0.12, `${mean(sex.男).toFixed(2)}、${mean(sex.女).toFixed(2)}`);
}
if (on('page')) {
const r = rng(6);
// 頁面上的流年、流月（流年含大運底色）；流年跟大運、流年干支兩邊都相反的不該有
const py = [], pm = []; let odd = 0;
for (let i = 0; i < 45; i++) {
  const s = await sys('bazi', randBirth(r));
  const D = s.decades(); if (!D) continue;
  for (const d of D.slice(1, 8)) for (const y of s.decade(d.k).years) { py.push(y.level); const Y = d.halves[y.y - d.startYear < 5 ? 'front' : 'back']; if (side(y.level) * Math.sign(Math.round(Y * 10)) < 0 && Math.abs(Y) > 3 && Math.abs(y.score) > 2.5) odd++; }
  if (i < 25) for (const p of s.year(2026 + i % 9).periods) pm.push(p.level);
}
check('頁面流年（含大運）', fair(py, 8, 40), show(py)); check('頁面流月', fair(pm, 8, 40), show(pm));
check('大運很差卻有利、大運很好卻費力的年份', odd / py.length < 0.05, `${(odd / py.length * 100).toFixed(1)}%`);
// 界線：比例只差一點點時，喜忌相反的十神影響要變小
let jump = 0, nEdge = 0;
for (let i = 0; i < 900; i++) { const c = B.natalChart(lib, randBirth(r)); if (!c.edge) continue; nEdge++; for (const g of c.edge.groups) if (!(B.godFactor(c, g) <= 1 && B.godFactor(c, g) >= 0.2)) jump++; }
check('靠近身強身弱界線的命盤有減輕影響', jump === 0 && nEdge > 90 && nEdge < 300, `${nEdge}／900`);
}
if (on('astro')) {
const ys = [], ms = []; let opp = 0;
const q = rng(17);
for (let i = 0; i < 30; i++) { const n = S.natalAstro(A, randBirth(q)); for (let y = 2013 + (i % 4); y < 2042; y += 4) { const Y = S.yearScore(A, n, y).level; ys.push(Y); if ((y - i) % 3 === 0) for (const m of [i % 12, (i + 5) % 12]) { const M = S.monthScore(A, n, y, m).level; ms.push(M); if (side(M) * side(Y) < 0) opp++; } } }
check('星座流年', fair(ys), show(ys)); check('星座流月', fair(ms), show(ms)); check('星座年月方向相反', opp / ms.length < 0.2, `${Math.round(opp / ms.length * 100)}%`);
}
done();
